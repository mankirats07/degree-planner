import { describe, expect, it } from 'vitest';
import { catalog as cat } from '../src/model/load';
import { initialPlan, moveCourse, type PlanState } from '../src/plan/state';
import { boardTerms, termReport } from '../src/plan/termCheck';

const F26 = '202690', W27 = '202710', S27 = '202750', F27 = '202790', W28 = '202810', F28 = '202890';
const base = initialPlan(cat);
const place = (p: PlanState, moves: Record<string, string>) => Object.entries(moves).reduce((q, [c, t]) => moveCourse(q, c, t), p);
const errors = (p: PlanState, t: string) => termReport(cat, p, t).issues.filter(i => i.severity === 'error').map(i => i.text);

describe('term validation', () => {
  it('my in-progress and registered terms have no errors', () => {
    expect(errors(base, F26)).toEqual([]);
    expect(errors(base, W27)).toEqual([]);
    expect(termReport(cat, base, W27).fits).toBe(true);
  });

  it('names the clashing pair', () => {
    const p = place(base, { 'MATH 2132': W27 });
    expect(errors(p, W27).join(' ')).toMatch(/MATH 2130 and MATH 2132 clash in every section combination: Mon 8:30/);
  });

  it('prerequisite not finished in an earlier term', () => {
    const p = place(base, { 'MATH 3132': F27, 'MATH 2132': F27 });
    expect(errors(p, F27).join(' ')).toMatch(/MATH 3132 needs MATH 2132 finished in an earlier term \(it is in this same term\)/);
  });

  it('co-requisite may be in the same term but not later', () => {
    const same = place(base, { 'MECH 2262': W28, 'MATH 2132': W28 });
    expect(errors(same, W28).join(' ')).not.toMatch(/MECH 2262 needs MATH 2132/);
    const later = place(base, { 'MECH 2262': F27, 'MATH 2132': W28 });
    expect(errors(later, F27).join(' ')).toMatch(/MECH 2262 needs MATH 2132 earlier or in the same term \(it is in Winter 2028\)/);
  });

  it('not offered that season', () => {
    const p = place(base, { 'CHEM 1126': W28 });
    expect(errors(p, W28).join(' ')).toMatch(/CHEM 1126 isn't offered in Winter — it runs in Fall only/);
  });

  it('Summer allows only courses marked summer, with no clash check', () => {
    const p = place({ ...base, summers: [S27] }, { 'MATH 2132': S27, 'MECH 2222': S27 });
    const e = errors(p, S27).join(' ');
    expect(e).toMatch(/MECH 2222 isn't marked as a Summer course/);
    expect(e).not.toMatch(/MATH 2132/);
  });

  it('credit hours earned before the term', () => {
    const p = place(base, { 'ENG 3020': F27 });
    expect(errors(p, F27).join(' ')).toMatch(/ENG 3020 needs 72 credit hours earned before the term; you'll have \d+/);
  });

  it('too many courses or credit hours', () => {
    const p = place(base, { 'MECH 2222': F27, 'MECH 2150': F27, 'MECH 2262': F27, 'MECH 3482': F27, 'MECH 3170': F27, 'MATH 2132': F27 });
    const e = errors(p, F27).join(' ');
    expect(e).toMatch(/credit hours is over your 18-hour cap/);
    expect(e).toMatch(/6 courses is more than your maximum of 5/);
  });

  it('forecast terms are labelled', () => {
    const p = place(base, { 'MECH 2222': F28 });
    expect(termReport(cat, p, F28).issues.some(i => i.kind === 'forecast')).toBe(true);
    expect(termReport(cat, p, F28).source).toBe('Forecast from Fall 2026');
  });

  it('board shows Summer only when switched on', () => {
    expect(boardTerms(cat, base)).not.toContain(S27);
    expect(boardTerms(cat, { ...base, summers: [S27] })).toContain(S27);
    expect(boardTerms(cat, base)[0]).toBe(F26);
  });
});
