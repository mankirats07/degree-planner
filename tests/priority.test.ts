import { describe, expect, it } from 'vitest';
import { catalog as cat } from '../src/model/load';
import { initialPlan, statuses, activeCourses } from '../src/plan/state';
import { criticalPaths, rankCourses, remainingCourses } from '../src/plan/priority';

const plan = initialPlan(cat);

describe('statuses from my record', () => {
  const st = statuses(cat, plan, activeCourses(cat, plan));
  it('reads done / in progress / registered from me.json', () => {
    expect(st['MATH 1510']).toBe('done'); // via MATH 1500
    expect(st['WRITTEN']).toBe('done'); // via WOMN 1600
    expect(st['MECH 2202']).toBe('in-progress');
    expect(st['MATH 2130']).toBe('registered');
  });
  it('available vs locked', () => {
    expect(st['MATH 2132']).toBe('available');
    expect(st['MECH 2222']).toBe('available');
    expect(st['CHEM 1126']).toBe('available'); // CHEM 1110 (its co-req) is in progress
    expect(st['MATH 3132']).toBe('locked'); // needs MATH 2132
    expect(st['MECH 4860']).toBe('locked');
  });
});

describe('ranking', () => {
  const ranks = rankCourses(cat, plan);
  const r = (c: string) => ranks.find(x => x.code === c)!;

  it('only ranks courses still to decide on', () => {
    const codes = ranks.map(x => x.code);
    expect(codes).not.toContain('MATH 2130');
    expect(codes).toContain('MATH 2132');
    expect(codes).toHaveLength(remainingCourses(cat, plan).length);
  });

  it('critical path: a pre-requisite adds a term, a co-requisite does not', () => {
    const cp = criticalPaths(cat, remainingCourses(cat, plan));
    // MATH 3132 -> MECH 3430 -> MECH 4900 (elective): 3 terms
    expect(cp['MATH 3132']).toBeGreaterThanOrEqual(3);
    // MATH 2132 is needed before MATH 3132, so it is at least one term longer
    expect(cp['MATH 2132']).toBeGreaterThan(cp['MATH 3132']);
    expect(cp['MECH 4860']).toBe(1);
  });

  it('offering restriction and scarcity', () => {
    expect(r('CHEM 1126').offering).toBe('Fall only');
    expect(r('MECH 3992').offering).toBe('Winter only');
    expect(r('MECH 2222').offering).toBe('Fall and Winter');
    expect(r('MATH 2132').options.W).toBe(1); // one lecture, one tutorial in Winter
  });

  it('MATH 2132 ranks near the top', () => {
    expect(ranks.slice(0, 5).map(x => x.code)).toContain('MATH 2132');
  });

  it('score equals the sum of its breakdown', () => {
    for (const x of ranks) expect(x.score).toBeCloseTo(Object.values(x.breakdown).reduce((a, b) => a + b, 0));
  });
});
