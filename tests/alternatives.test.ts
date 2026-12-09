import { describe, expect, it } from 'vitest';
import { catalog as cat } from '../src/model/load';
import { initialPlan } from '../src/plan/state';
import { runVariant, variantsFor } from '../src/plan/alternatives';

describe('alternative plans', () => {
  const plan = initialPlan(cat);
  const vs = variantsFor(cat, plan);

  it('offers "no summer" and "with Summer 2027 MATH 2132"', () => {
    expect(vs.map(v => v.label)).toEqual(expect.arrayContaining(['No summer course', 'With Summer 2027 (MATH 2132)']));
    expect(vs.length).toBeLessThanOrEqual(3);
  });

  it('all variants finish within the 10-second budget', () => {
    const t0 = Date.now();
    const rs = vs.map(v => runVariant(cat, plan, v, Math.floor(10000 / vs.length)));
    expect(Date.now() - t0).toBeLessThan(11000);
    const by = Object.fromEntries(rs.map(r => [r.variant.id, r]));
    expect(by.none.finish).toBe('203090');
    expect(by.summer1.finish).toBe('203010');
  }, 15000);
});
