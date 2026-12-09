import { describe, expect, it } from 'vitest';
import { catalog as cat } from '../src/model/load';
import { initialPlan, moveCourse } from '../src/plan/state';
import { electiveSummary, toggleElective } from '../src/plan/electives';
import { checkModel, modelKeys } from '../src/plan/models';

const base = initialPlan(cat);

describe('technical electives and the Mechatronics stream', () => {
  it('the default picks meet the requirement (5 electives, at least 3 Mechatronics)', () => {
    const s = electiveSummary(cat, base);
    expect(s.chosen).toHaveLength(5);
    expect(s.streams[0]).toMatchObject({ name: 'Mechatronics', min: 3, met: true });
    expect(s.problems).toEqual([]);
  });

  it('MECH 4234, 4236 and 4238 need a department waiver (MECH 3550 is cancelled)', () => {
    for (const c of ['MECH 4234', 'MECH 4236', 'MECH 4238']) expect(cat.course(c).waiver).toMatch(/MECH 3550/);
    expect(electiveSummary(cat, base).waivers.sort()).toEqual(['MECH 4234', 'MECH 4236', 'MECH 4238']);
  });

  it('flags stream electives not offered this year', () => {
    for (const c of ['MECH 4134', 'MECH 4232', 'MECH 4332']) expect(cat.notOfferedThisYear(c)).toBe(true);
    for (const c of ['MECH 4900', 'MECH 4234', 'MECH 4236', 'MECH 4238']) expect(cat.notOfferedThisYear(c)).toBe(false);
  });

  it('explains what is missing', () => {
    let p = toggleElective(base, 'MECH 4234');
    p = toggleElective(p, 'MECH 4236');
    p = toggleElective(p, 'MECH 4238');
    const s = electiveSummary(cat, p);
    expect(s.problems.join(' ')).toMatch(/Pick 3 more technical electives/);
    expect(s.problems.join(' ')).toMatch(/Mechatronics stream needs at least 3 of its courses; you have 1/);
  });

  it('dropping a placed elective takes it off the plan', () => {
    const p = toggleElective(moveCourse(base, 'MECH 4900', '202990'), 'MECH 4900');
    expect(p.at['MECH 4900']).toBeUndefined();
    expect(p.te).not.toContain('MECH 4900');
  });
});

describe('official model programs against the real timetable', () => {
  const by = Object.fromEntries(modelKeys(cat).map(m => [m.key, checkModel(cat, base, m.key)]));

  it('loads Model A, Model B and the 4-year model', () => {
    expect(Object.keys(by).sort()).toEqual(['A', 'B', 'Y4']);
    expect(by.A.terms).toHaveLength(8);
    expect(by.Y4.terms).toHaveLength(6);
  });

  it('Model B breaks in Winter 2028: MECH 3482 and MECH 3542 clash on Thursday', () => {
    const w28 = by.B.terms.find(t => t.term === '202810')!;
    expect(w28.breaks.map(b => b.text).join(' ')).toMatch(/MECH 3482 and MECH 3542 clash in every section combination: Thu/);
  });

  it('the 4-year model breaks in Fall 2027: MECH 3212 and MECH 3482 clash on Friday 14:30', () => {
    const f27 = by.Y4.terms.find(t => t.term === '202790')!;
    expect(f27.breaks.map(b => b.text).join(' ')).toMatch(/MECH 3212 and MECH 3482 clash in every section combination: Fri 14:30/);
  });

  it('the 4-year model takes Written English and the complementary elective in first year', () => {
    expect(by.Y4.assumedDone.sort()).toEqual(['COMP ELECTIVE', 'WRITTEN']);
  });

  it("Model A's own required courses fit; only elective slots break", () => {
    const coreBreaks = by.A.terms.flatMap(t => t.breaks).filter(b => !/technical-elective slot/.test(b.text));
    expect(coreBreaks).toEqual([]);
  });
});
