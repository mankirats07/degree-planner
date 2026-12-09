// Turns the rows of the Registrar's public class-schedule spreadsheet into data/sections/<term>.json.
//
// The parser does NOT depend on column order: it finds the header row and recognises columns by name
// (see COLUMNS below). If the Registrar renames a column, add the new name to the matching list.
// One spreadsheet row = one meeting (a section with two meeting times has two rows).
import type { Meeting, Section, SectionType } from '../src/model/types';

export type Cell = string | number | Date | null;

/** Header names (lower-case, letters and digits only) recognised for each field. */
export const COLUMNS = {
  subject: ['subject', 'subj', 'subjectcode', 'sub'],
  number: ['coursenumber', 'number', 'crse', 'courseno', 'catalognumber', 'coursenum', 'crsenumb', 'crsenum'],
  course: ['course', 'coursecode', 'courseid'],
  section: ['section', 'sec', 'sectionnumber', 'seqnumb', 'seq', 'sectionno'],
  crn: ['crn', 'coursereferencenumber'],
  type: ['scheduletype', 'scheduletypedescription', 'schedtype', 'type', 'activity', 'sectiontype', 'component'],
  days: ['days', 'day', 'meetingdays', 'daysofweek'],
  start: ['begintime', 'starttime', 'begin', 'start', 'timestart', 'from'],
  end: ['endtime', 'end', 'timeend', 'to'],
  time: ['time', 'times', 'meetingtime', 'meetingtimes'],
  startDate: ['startdate', 'begindate', 'datestart', 'firstday', 'sectionstartdate'],
  endDate: ['enddate', 'dateend', 'lastday', 'sectionenddate'],
  dates: ['dates', 'meetingdates', 'daterange'],
  instructor: ['instructor', 'instructors', 'primaryinstructor', 'faculty', 'instructorname'],
  frequency: ['frequency', 'weeks', 'pattern'],
} as const;
type Field = keyof typeof COLUMNS;

/** Single-day columns some exports use instead of a "Days" column. */
const DAY_COLUMNS: Record<string, string> = {
  m: 'M', mon: 'M', monday: 'M', t: 'T', tu: 'T', tue: 'T', tues: 'T', tuesday: 'T', w: 'W', wed: 'W', wednesday: 'W',
  r: 'R', th: 'R', thu: 'R', thur: 'R', thurs: 'R', thursday: 'R', f: 'F', fri: 'F', friday: 'F',
  s: 'S', sat: 'S', saturday: 'S', u: 'U', sun: 'U', sunday: 'U',
};

const norm = (v: Cell) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const text = (v: Cell) => (v instanceof Date ? v.toISOString() : String(v ?? '')).trim();

export interface HeaderMap { row: number; cols: Partial<Record<Field, number>>; dayCols: [number, string][] }

/** Find the header row (within the first 30 rows) and which column holds each field. */
export function findHeader(rows: Cell[][]): HeaderMap | null {
  for (let r = 0; r < Math.min(rows.length, 30); r++) {
    const cells = rows[r].map(norm);
    const cols: HeaderMap['cols'] = {};
    for (const [field, names] of Object.entries(COLUMNS) as [Field, readonly string[]][]) {
      // exact name first, then the first header that starts with a known name
      let i = cells.findIndex(c => names.includes(c));
      if (i < 0) i = cells.findIndex(c => c && names.some(n => n.length > 3 && c.startsWith(n)));
      if (i >= 0 && !Object.values(cols).includes(i)) cols[field] = i;
    }
    const dayCols: [number, string][] = [];
    cells.forEach((c, i) => { if (DAY_COLUMNS[c] && !Object.values(cols).includes(i)) dayCols.push([i, DAY_COLUMNS[c]]); });
    const hasCourse = (cols.subject !== undefined && cols.number !== undefined) || cols.course !== undefined;
    const hasTime = cols.start !== undefined || cols.time !== undefined;
    const hasDays = cols.days !== undefined || dayCols.length >= 3;
    if (hasCourse && cols.section !== undefined && hasTime && hasDays) return { row: r, cols, dayCols };
  }
  return null;
}

/** "10:00", "10:00 AM", "1:30pm", "1030", 0.4375 (Excel), Date -> minutes after midnight. null if not a time. */
export function parseClock(v: Cell): number | null {
  if (v === null || v === '') return null;
  if (v instanceof Date) return v.getUTCHours() * 60 + v.getUTCMinutes();
  if (typeof v === 'number') {
    if (v >= 0 && v < 1) return Math.round(v * 1440);
    if (v >= 0 && v <= 2359 && v % 100 < 60) return Math.floor(v / 100) * 60 + (v % 100);
    return null;
  }
  const m = String(v).trim().toLowerCase().match(/^(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?m?\.?$/);
  if (!m) return null;
  let h = +m[1];
  const min = m[2] ? +m[2] : 0;
  if (m[3] === 'p' && h < 12) h += 12;
  if (m[3] === 'a' && h === 12) h = 0;
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** "10:00 am - 11:15 am" or "1000-1115" -> [start, end]. */
export function parseRange(v: Cell): [number, number] | null {
  const parts = String(v ?? '').split(/\s*[-–]\s*/);
  if (parts.length !== 2) return null;
  let a = parseClock(parts[0]), b = parseClock(parts[1]);
  if (a === null || b === null) return null;
  // "1:00-2:15 pm": the am/pm only on the end time applies to the start too
  if (/p/i.test(parts[1]) && !/[ap]/i.test(parts[0]) && a < 12 * 60 && a + 12 * 60 < b) a += 12 * 60;
  if (b <= a && b < 12 * 60) b += 12 * 60;
  return [a, b];
}

/** "MWF", "TR", "T Th", "Mon Wed Fri" -> "MWF" / "TR" / "TR" / "MWF". "" for TBA/online. */
export function parseDays(v: Cell): string {
  let s = String(v ?? '').toUpperCase();
  if (/TBA|ONLINE|ARRANGED/.test(s)) return '';
  s = s.replace(/THURSDAY|THURS|THUR|THU|TH/g, 'R').replace(/TUESDAY|TUES|TUE|TU/g, 'T')
    .replace(/MONDAY|MON/g, 'M').replace(/WEDNESDAY|WED/g, 'W').replace(/FRIDAY|FRI/g, 'F')
    .replace(/SATURDAY|SAT|SA/g, 'S').replace(/SUNDAY|SUN|SU/g, 'U');
  const out = [...new Set([...s].filter(c => 'MTWRFSU'.includes(c)))];
  return 'MTWRFSU'.split('').filter(d => out.includes(d)).join('');
}

/** Excel serial, Date, "2026-09-03", "Sep 3, 2026", "09/03/2026" -> "2026-09-03". */
export function parseDate(v: Cell): string | undefined {
  if (v === null || v === '') return undefined;
  let d: Date | null = null;
  if (v instanceof Date) d = v;
  else if (typeof v === 'number' && v > 20000 && v < 80000) d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
  else {
    const s = String(v).trim();
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (iso) d = new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
    else if (mdy) d = new Date(Date.UTC(+mdy[3], +mdy[1] - 1, +mdy[2]));
    else if (!isNaN(Date.parse(s + ' UTC'))) d = new Date(Date.parse(s + ' UTC'));
  }
  return d && !isNaN(+d) ? d.toISOString().slice(0, 10) : undefined;
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dayDiff = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;

/** Section type from the type column, falling back to the section letter (A = lecture, B = lab, T = tutorial). */
export function sectionType(typeCell: Cell, section: string): SectionType {
  const t = String(typeCell ?? '').toLowerCase();
  if (/tut|seminar|discussion|recitation/.test(t)) return 'tutorial';
  if (/lab/.test(t)) return 'lab';
  if (/lec|class|online|distance|web/.test(t)) return 'lecture';
  const c = section.trim().toUpperCase()[0];
  return c === 'B' ? 'lab' : c === 'T' ? 'tutorial' : 'lecture';
}

export interface ParseResult {
  sections: Section[];
  /** Course codes found in the needed subjects but not in courses.json (maybe new electives). */
  unknown: string[];
  /** Rows that couldn't be read, with the reason. */
  skipped: string[];
  header: HeaderMap;
}

/**
 * Parse spreadsheet rows. `keep(code)` decides which courses to write (the program's courses);
 * `subjects` are the subjects whose other courses get reported as `unknown`.
 */
export function parseSchedule(rows: Cell[][], keep: (code: string) => boolean, subjects: Set<string>): ParseResult {
  const header = findHeader(rows);
  if (!header) throw new Error('Could not find the header row (needs columns like Subject, Course, Section, Days, Begin Time, End Time).');
  const { cols, dayCols } = header;
  const get = (row: Cell[], f: Field) => (cols[f] !== undefined ? row[cols[f]!] ?? null : null);

  type Acc = { s: Section; rows: (Meeting & { _alt?: boolean })[] };
  const bySection = new Map<string, Acc>();
  const unknown = new Set<string>();
  const skipped: string[] = [];

  for (let r = header.row + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every(c => c === null || c === '')) continue;
    let subj = text(get(row, 'subject')).toUpperCase();
    let num = text(get(row, 'number')).toUpperCase();
    let sec = text(get(row, 'section')).toUpperCase();
    if ((!subj || !num) && cols.course !== undefined) {
      const m = text(get(row, 'course')).toUpperCase().match(/^([A-Z]{2,5})\s*-?\s*(\d{4})(?:\s*-?\s*([A-Z]\d{2}))?/);
      if (m) { subj = m[1]; num = m[2]; sec ||= m[3] ?? ''; }
    }
    num = num.replace(/\.0$/, '');
    if (!/^[A-Z]{2,5}$/.test(subj) || !/^\d{4}$/.test(num) || !sec) continue; // not a course row (sub-header, blank, notes)
    const code = `${subj} ${num}`;
    if (!keep(code)) { if (subjects.has(subj)) unknown.add(code); continue; }

    const key = `${code}|${sec}`;
    let acc = bySection.get(key);
    if (!acc) {
      acc = { s: { course: code, section: sec, crn: text(get(row, 'crn')).replace(/\.0$/, ''), type: sectionType(get(row, 'type'), sec), instructor: null, meetings: [] }, rows: [] };
      bySection.set(key, acc);
    }
    const instr = text(get(row, 'instructor'));
    if (instr && !acc.s.instructor && !/^tba$/i.test(instr)) acc.s.instructor = instr.replace(/\s*\(P\)\s*/g, '').replace(/\s+/g, ' ');
    if (instr && /^tba$/i.test(instr) && !acc.s.instructor) acc.s.instructor = 'TBA';
    if (!acc.s.crn) acc.s.crn = text(get(row, 'crn')).replace(/\.0$/, '');

    // days
    let days = cols.days !== undefined ? parseDays(get(row, 'days')) : '';
    if (!days && dayCols.length) days = 'MTWRFSU'.split('').filter(d => dayCols.some(([i, x]) => x === d && text(row[i] ?? null) !== '')).join('');
    // times
    let range: [number, number] | null = null;
    if (cols.start !== undefined && cols.end !== undefined) {
      const a = parseClock(get(row, 'start')), b = parseClock(get(row, 'end'));
      if (a !== null && b !== null) range = [a, b];
    }
    if (!range && cols.time !== undefined) range = parseRange(get(row, 'time'));
    if (!range && cols.start !== undefined) range = parseRange(get(row, 'start'));
    if (!days || !range) {
      if (days || range) skipped.push(`${code} ${sec}: incomplete meeting (days "${days}", time ${range ? hhmm(range[0]) : '?'}) — treated as no set time`);
      continue; // online / TBA: section with no meetings
    }
    if (range[1] <= range[0]) { skipped.push(`${code} ${sec}: end time before start time`); continue; }
    // dates
    let from = parseDate(get(row, 'startDate')), to = parseDate(get(row, 'endDate'));
    if (!from && cols.dates !== undefined) {
      const ds = text(get(row, 'dates')).split(/\s*(?:-|–|to)\s*(?=\d|[A-Z][a-z]{2})/);
      from = parseDate(ds[0]); to = parseDate(ds[1] ?? null);
    }
    const alt = /alt|bi-?weekly|every (other|2nd|second)|odd|even/i.test(text(get(row, 'frequency')));
    acc.rows.push({ days, start: hhmm(range[0]), end: hhmm(range[1]), ...(from ? { from } : {}), ...(to ? { to } : {}), ...(alt ? { alternating: true } : {}) });
  }

  // Merge each section's rows into meetings. Rows with the same day/time but short, spaced-out date ranges
  // (e.g. a lab listed once per meeting date, two weeks apart) become one "alternating" meeting.
  for (const { s, rows: ms } of bySection.values()) {
    const groups = new Map<string, typeof ms>();
    for (const m of ms) {
      const k = `${m.days}|${m.start}|${m.end}`;
      groups.set(k, [...(groups.get(k) ?? []), m]);
    }
    for (const g of groups.values()) {
      const uniq = g.filter((m, i) => g.findIndex(x => x.from === m.from && x.to === m.to) === i);
      const dated = uniq.filter(m => m.from && m.to).sort((a, b) => a.from!.localeCompare(b.from!));
      const shortSpans = dated.length >= 2 && dated.every(m => dayDiff(m.from!, m.to!) <= 7);
      const gaps = dated.slice(1).map((m, i) => dayDiff(dated[i].from!, m.from!));
      const alternating = uniq.some(m => m.alternating) || (shortSpans && gaps.every(d => d >= 13));
      const merged: Meeting = { days: g[0].days, start: g[0].start, end: g[0].end };
      const froms = uniq.map(m => m.from).filter(Boolean).sort() as string[];
      const tos = uniq.map(m => m.to).filter(Boolean).sort() as string[];
      if (froms.length) merged.from = froms[0];
      if (tos.length) merged.to = tos[tos.length - 1];
      if (alternating) merged.alternating = true;
      s.meetings.push(merged);
    }
  }
  const sections = [...bySection.values()].map(a => a.s)
    .sort((a, b) => a.course.localeCompare(b.course) || a.section.localeCompare(b.section));
  return { sections, unknown: [...unknown].sort(), skipped, header };
}
