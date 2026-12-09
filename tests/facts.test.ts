// Facts checked against the published 2026-27 schedule and catalog (from PROMPT.md).
// If one of these starts failing after a data update, the DATA changed — check it before touching the code.
import { describe, expect, it } from 'vitest';
import { catalog as cat } from '../src/model/load';
import { Catalog } from '../src/model/catalog';
import { clashSentences, courseOptions, explainClash, solveTerm } from '../src/sched/sections';
import { initialPlan } from '../src/plan/state';
import { solvePlan } from '../src/plan/solver';
import { termReport } from '../src/plan/termCheck';

const FALL = '202690', WINTER = '202710';

describe('checked facts', () => {
  it('MATH 2130 and MATH 2132 cannot share Winter 2027 (single lectures, both MWF 8:30)', () => {
    for (const c of ['MATH 2130', 'MATH 2132']) {
      const lectures = cat.scheduleFor(WINTER)!.file.sections.filter(s => s.course === c && s.type === 'lecture');
      expect(lectures).toHaveLength(1);
      expect(lectures[0].meetings).toEqual([{ days: 'MWF', start: '08:30', end: '09:20' }]);
    }
    expect(solveTerm(cat, WINTER, ['MATH 2130', 'MATH 2132'])).toBeNull();
    const r = explainClash(cat, WINTER, ['MATH 2130', 'MATH 2132']);
    expect(r.pairs).toHaveLength(1);
    expect(r.pairs[0].where).toMatch(/Mon 8:30/);
  });

  it("MATH 2130's Winter tutorial (Thu 11:30) clashes with MECH 2222's Thursday 11:30-13:20 lecture", () => {
    expect(solveTerm(cat, WINTER, ['MATH 2130', 'MECH 2222'])).toBeNull();
    const text = clashSentences(explainClash(cat, WINTER, ['MATH 2130', 'MECH 2222'])).join(' ');
    expect(text).toMatch(/Thu 11:30–12:45 \(MATH 2130\) vs Thu 11:30–13:20 \(MECH 2222\)/);
  });

  it('MECH 2262 needs MATH 2130 as a prerequisite and MATH 2132 as a pre- or co-requisite', () => {
    const c = cat.course('MECH 2262');
    expect(Catalog.reqCodes(c.pre)).toContain('MATH 2130');
    expect(Catalog.reqCodes(c.pre)).not.toContain('MATH 2132');
    expect(Catalog.reqCodes(c.co)).toContain('MATH 2132');
  });

  it('MECH 4900 and capstone MECH 4860 both meet Tue/Thu 10:00 in Fall, so they cannot share a term', () => {
    expect(solveTerm(cat, FALL, ['MECH 4900', 'MECH 4860'])).toBeNull();
    const r = explainClash(cat, FALL, ['MECH 4900', 'MECH 4860']);
    expect(r.pairs[0].where).toMatch(/^(Tue|Thu) 10:00/);
  });

  it('Fall: MECH 3212 and MECH 3482 clash on Friday 14:30', () => {
    expect(solveTerm(cat, FALL, ['MECH 3212', 'MECH 3482'])).toBeNull();
    expect(explainClash(cat, FALL, ['MECH 3212', 'MECH 3482']).pairs[0].where).toMatch(/^Fri 14:30/);
  });

  it('Winter: MECH 3482 and MECH 3542 clash on Thursday', () => {
    expect(solveTerm(cat, WINTER, ['MECH 3482', 'MECH 3542'])).toBeNull();
    expect(explainClash(cat, WINTER, ['MECH 3482', 'MECH 3542']).pairs[0].where).toMatch(/^Thu/);
  });

  it("PHYS 1070's only Fall lab is Monday 8:30-11:25", () => {
    const labs = cat.scheduleFor(FALL)!.file.sections.filter(s => s.course === 'PHYS 1070' && s.type === 'lab');
    expect(labs).toHaveLength(1);
    expect(labs[0].meetings).toEqual([{ days: 'M', start: '08:30', end: '11:25' }]);
  });

  it('CHEM 1126, MECH 3982 and MECH 4860 run in Fall only; MECH 3992 in Winter only', () => {
    for (const c of ['CHEM 1126', 'MECH 3982', 'MECH 4860']) expect(cat.seasons(c)).toEqual(['F']);
    expect(cat.seasons('MECH 3992')).toEqual(['W']);
  });

  it('my registered Winter 2027 sections fit together, with ENG 3000 A02 too', () => {
    const pins = { 'MATH 2130': ['A01', 'B01'], 'PHYS 1070': ['A01', 'B06'], 'STAT 2220': ['A01', 'B01'], 'ENG 2040': ['A02'] };
    const codes = Object.keys(pins);
    expect(solveTerm(cat, WINTER, codes, pins)).not.toBeNull();
    expect(solveTerm(cat, WINTER, [...codes, 'ENG 3000'], { ...pins, 'ENG 3000': ['A02'] })).not.toBeNull();
  });

  it('with my record and MATH 2132 in Summer 2027, a clash-free plan finishes Winter 2030 at <=18 credit hours per term', () => {
    const plan = initialPlan(cat);
    const r = solvePlan(cat, plan, { summers: ['202750'], timeLimitMs: 30000 });
    expect(r.status).toBe('ok');
    expect(r.finish).toBe('203010');
    expect(r.at['MATH 2132']).toBe('202750');
    expect(r.proven).toBe(true); // Fall 2029 is provably impossible
    const p = { ...plan, at: r.at, summers: ['202750'] };
    for (const t of new Set(Object.values(r.at).filter(t => t !== 'done'))) {
      const rep = termReport(cat, p, t);
      expect(rep.ch).toBeLessThanOrEqual(18);
      expect(rep.fits).toBe(true);
      expect(rep.issues.filter(i => i.severity === 'error')).toEqual([]);
    }
  }, 40000);

  it('without any summer course, the earliest finish is Fall 2030', () => {
    const r = solvePlan(cat, initialPlan(cat), { summers: [], timeLimitMs: 30000 });
    expect(r.status).toBe('ok');
    expect(r.finish).toBe('203090');
    expect(r.proven).toBe(true);
    expect(r.impossible).toContain('203010'); // Winter 2030 searched exhaustively and ruled out
  }, 40000);
});

describe('data model', () => {
  it('equivalents map to program courses', () => {
    expect(cat.canonical('MATH 1500')).toBe('MATH 1510');
    expect(cat.canonical('MATH 1700')).toBe('MATH 1710');
    expect(cat.canonical('WOMN 1600')).toBe('WRITTEN');
  });

  it('and/or requirements', () => {
    const done = new Set(['A', 'C']);
    const ok = (c: string) => done.has(c);
    expect(Catalog.reqMet(['A', { any: ['B', 'C'] }], ok)).toBe(true);
    expect(Catalog.reqMet(['A', 'B'], ok)).toBe(false);
    expect(Catalog.reqMissing(['A', 'B', { any: ['D', 'E'] }], ok)).toEqual(['B', 'one of D or E']);
  });

  it('future terms reuse the latest same-season schedule as a forecast; Summer has none', () => {
    expect(cat.scheduleFor('202790')).toMatchObject({ forecast: true, file: { term: '202690' } });
    expect(cat.scheduleFor('202810')).toMatchObject({ forecast: true, file: { term: '202710' } });
    expect(cat.scheduleFor('202750')).toBeNull();
  });

  it('alternating-week labs are marked', () => {
    const opts = courseOptions(cat, 'MECH 3542', FALL)!;
    expect(opts.some(o => o.slots.some(s => s.alternating))).toBe(true);
  });

  it('pins narrow the options; an impossible pin leaves none', () => {
    expect(courseOptions(cat, 'PHYS 1070', WINTER, ['A01', 'B06'])).toHaveLength(1);
    expect(courseOptions(cat, 'PHYS 1070', WINTER, ['A09'])).toEqual([]);
  });
});
