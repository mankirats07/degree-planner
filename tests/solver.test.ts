// Auto-planner behaviour beyond the checked facts: pins, kept courses, co-op terms, settings.
import { describe, expect, it } from 'vitest';
import { catalog as cat } from '../src/model/load';
import { initialPlan, moveCourse, setPins, type PlanState } from '../src/plan/state';
import { solvePlan } from '../src/plan/solver';
import { termReport } from '../src/plan/termCheck';

const clean = (p: PlanState, at: Record<string, string>) => {
  const q = { ...p, at };
  return [...new Set(Object.values(at).filter(t => t !== 'done'))]
    .flatMap(t => termReport(cat, q, t).issues.filter(i => i.severity === 'error').map(i => `${t}: ${i.text}`));
};

describe('auto-planner', () => {
  const base = initialPlan(cat);

  it('keeps done, in-progress and registered courses where they are', () => {
    const r = solvePlan(cat, base, { summers: [], timeLimitMs: 15000 });
    for (const [c, t] of Object.entries(base.at)) expect(r.at[c]).toBe(t);
  }, 20000);

  it('respects a pinned course and section in a future term', () => {
    let p = moveCourse(base, 'MECH 2222', '202810');
    p = setPins(p, '202810', 'MECH 2222', ['A01', 'B02']);
    const r = solvePlan(cat, p, { summers: ['202750'], timeLimitMs: 15000 });
    expect(r.status).toBe('ok');
    expect(r.at['MECH 2222']).toBe('202810');
    expect(clean(p, r.at)).toEqual([]);
  }, 20000);

  it('a co-op work term blocks the whole term', () => {
    const p = moveCourse(base, 'ENG 4800', '202890');
    const r = solvePlan(cat, p, { summers: ['202750'], timeLimitMs: 15000 });
    expect(r.status).toBe('ok');
    const inFall28 = Object.entries(r.at).filter(([, t]) => t === '202890').map(([c]) => c);
    expect(inFall28).toEqual(['ENG 4800']);
    expect(clean(p, r.at)).toEqual([]);
    expect(r.finish! > '203010').toBe(true); // losing a term pushes graduation later
  }, 20000);

  it('obeys the course and credit-hour settings', () => {
    const p = { ...base, settings: { minCourses: 3, maxCourses: 4, maxCH: 16 } };
    const r = solvePlan(cat, p, { summers: [], timeLimitMs: 15000 });
    expect(r.status).toBe('ok');
    expect(clean(p, r.at)).toEqual([]);
  }, 20000);

  it('takes high-priority courses early', () => {
    const r = solvePlan(cat, base, { summers: [], timeLimitMs: 15000 });
    // MATH 2132 (top priority) goes in the first open term it can
    expect(r.at['MATH 2132']).toBe('202790');
  }, 20000);
});
