// The schedule importer, tested on spreadsheets shaped like a Registrar export.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { findHeader, parseClock, parseDate, parseDays, parseRange, parseSchedule, type Cell } from '../scripts/schedule-parser';
import { readWorkbookRows } from '../scripts/read-xlsx';
import { toSlots } from '../src/sched/meetings';

const keep = (c: string) => ['MECH 2222', 'MATH 2130', 'MECH 3542', 'PHYS 1070'].includes(c);
const subjects = new Set(['MECH', 'MATH', 'PHYS']);

const HEAD = ['Term', 'CRN', 'Subject', 'Course Number', 'Section', 'Schedule Type', 'Title', 'Days', 'Begin Time', 'End Time', 'Start Date', 'End Date', 'Instructor'];
const rows: Cell[][] = [
  ['University of Manitoba — Class Schedule (public)'],
  ['Fall 2027'],
  [],
  HEAD,
  ['202790', 11547, 'MECH', '2222', 'A01', 'Lecture', 'Mechanics of Materials', 'TR', '10:00 AM', '11:15 AM', '2027-09-08', '2027-12-09', 'Chen, Yuejian (P)'],
  ['202790', 11547, 'MECH', '2222', 'A01', 'Lecture', 'Mechanics of Materials', 'M', '12:30 PM', '2:20 PM', '2027-09-08', '2027-12-09', 'Chen, Yuejian (P)'],
  ['202790', 11548, 'MECH', '2222', 'B01', 'Laboratory', 'Mechanics of Materials', 'T', 1430, 1745, '2027-09-08', '2027-12-09', ''],
  ['202790', 11174, 'MATH', '2130', 'A01', 'Lecture', 'Eng Math Analysis 1', 'MWF', 0.3541666667, 0.3888888889, '2027-09-08', '2027-12-09', 'Davidson, Michelle'],
  ['202790', 23852, 'MATH', '2130', 'B01', 'Tutorial', 'Eng Math Analysis 1', 'T', '11:30', '12:45', '2027-09-08', '2027-12-09', 'TBA'],
  // alternating-week lab, listed once per meeting date, two weeks apart
  ['202790', 11645, 'MECH', '3542', 'B01', 'Laboratory', 'Eng Materials 2', 'T', '2:30 pm', '5:15 pm', '2027-09-14', '2027-09-14', ''],
  ['202790', 11645, 'MECH', '3542', 'B01', 'Laboratory', 'Eng Materials 2', 'T', '2:30 pm', '5:15 pm', '2027-09-28', '2027-09-28', ''],
  ['202790', 11645, 'MECH', '3542', 'B01', 'Laboratory', 'Eng Materials 2', 'T', '2:30 pm', '5:15 pm', '2027-10-12', '2027-10-12', ''],
  // online section
  ['202790', 99999, 'PHYS', '1070', 'D01', 'Lecture', 'Physics 2', 'TBA', '', '', '', '', 'Longo, Savino'],
  // not a program course, same subject: reported as unknown
  ['202790', 12345, 'MECH', '4999', 'A01', 'Lecture', 'New elective', 'MWF', '9:30', '10:20', '', '', 'X'],
  // other subject: ignored silently
  ['202790', 55555, 'HIST', '1500', 'A01', 'Lecture', 'History', 'MWF', '9:30', '10:20', '', '', 'Y'],
];

describe('schedule parser pieces', () => {
  it('reads times in every common shape', () => {
    expect(parseClock('10:00 AM')).toBe(600);
    expect(parseClock('2:30 pm')).toBe(870);
    expect(parseClock('12:00 PM')).toBe(720);
    expect(parseClock(1430)).toBe(870);
    expect(parseClock(0.375)).toBe(540);
    expect(parseClock('TBA')).toBeNull();
    expect(parseRange('1:00-2:15 pm')).toEqual([780, 855]);
    expect(parseRange('1000-1115')).toEqual([600, 675]);
  });
  it('reads days', () => {
    expect(parseDays('MWF')).toBe('MWF');
    expect(parseDays('T Th')).toBe('TR');
    expect(parseDays('Mon Wed Fri')).toBe('MWF');
    expect(parseDays('TR')).toBe('TR');
    expect(parseDays('TBA')).toBe('');
  });
  it('reads dates', () => {
    expect(parseDate('2027-09-08')).toBe('2027-09-08');
    expect(parseDate('09/08/2027')).toBe('2027-09-08');
    expect(parseDate(46638)).toBe('2027-09-08');
  });
  it('finds the header row below title rows', () => {
    expect(findHeader(rows)?.row).toBe(3);
  });
});

describe('parseSchedule', () => {
  const r = parseSchedule(rows, keep, subjects);
  const sec = (c: string, s: string) => r.sections.find(x => x.course === c && x.section === s)!;

  it('groups meeting rows into sections', () => {
    expect(sec('MECH 2222', 'A01').meetings.map(m => `${m.days} ${m.start}-${m.end}`)).toEqual(['TR 10:00-11:15', 'M 12:30-14:20']);
    expect(sec('MECH 2222', 'A01')).toMatchObject({ crn: '11547', type: 'lecture', instructor: 'Chen, Yuejian' });
    expect(sec('MECH 2222', 'B01')).toMatchObject({ type: 'lab', meetings: [{ days: 'T', start: '14:30', end: '17:45' }] });
    expect(sec('MATH 2130', 'A01').meetings[0]).toMatchObject({ days: 'MWF', start: '08:30', end: '09:20' });
    expect(sec('MATH 2130', 'B01').type).toBe('tutorial');
  });

  it('detects alternating-week labs from their dates', () => {
    expect(sec('MECH 3542', 'B01').meetings).toEqual([{ days: 'T', start: '14:30', end: '17:15', from: '2027-09-14', to: '2027-10-12', alternating: true }]);
  });

  it('keeps online sections with no meetings', () => {
    expect(sec('PHYS 1070', 'D01').meetings).toEqual([]);
  });

  it('keeps only program courses and reports new ones in the same subjects', () => {
    expect(new Set(r.sections.map(s => s.course))).toEqual(new Set(['MECH 2222', 'MATH 2130', 'MECH 3542', 'PHYS 1070']));
    expect(r.unknown).toEqual(['MECH 4999']);
  });

  it('every meeting it writes passes the validator', () => {
    for (const s of r.sections) expect(() => toSlots(s.meetings)).not.toThrow();
  });
});

describe('reading a real .xlsx file', () => {
  it('round-trips through ExcelJS', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Schedule');
    for (const row of rows) ws.addRow(row);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sched-')), '202790-class-schedule-public.xlsx');
    await wb.xlsx.writeFile(file);
    const [sheet] = await readWorkbookRows(file);
    const r = parseSchedule(sheet, keep, subjects);
    expect(r.sections).toHaveLength(6);
    expect(r.sections.find(s => s.course === 'MATH 2130' && s.section === 'A01')!.meetings[0].start).toBe('08:30');
  });
});
