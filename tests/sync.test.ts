// Sync merge rules and plan file loading.
import { describe, expect, it } from 'vitest';
import { catalog as cat } from '../src/model/load';
import { initialPlan, type PlanState } from '../src/plan/state';
import { decide, toRemote } from '../src/sync/merge';
import { parsePlanJson } from '../src/ui/usePlan';

const at = (p: PlanState, updatedAt: string, extra: Record<string, string> = {}): PlanState => ({ ...p, at: { ...p.at, ...extra }, updatedAt });
const base = at(initialPlan(cat), '2027-01-01T00:00:00.000Z');
const edited = (t: string) => at(base, t, { 'MECH 3482': '202790' });

describe('decide', () => {
  it('uploads when the cloud has nothing', () => expect(decide(base, null, null)).toBe('push'));
  it('does nothing when the content matches, whatever the timestamps', () => expect(decide(base, at(base, '2027-05-05T00:00:00.000Z'), null)).toBe('same'));
  it('pulls when only the cloud changed', () => expect(decide(base, edited('2027-02-01T00:00:00.000Z'), base.updatedAt)).toBe('pull'));
  it('pushes when only this device changed', () => expect(decide(edited('2027-02-01T00:00:00.000Z'), base, base.updatedAt)).toBe('push'));
  it('flags a conflict when both changed', () => {
    const other = at(base, '2027-03-01T00:00:00.000Z', { 'MECH 3482': '202890' });
    expect(decide(edited('2027-02-01T00:00:00.000Z'), other, base.updatedAt)).toBe('conflict');
  });
  it('flags a conflict on a device that never synced', () => expect(decide(edited('2027-02-01T00:00:00.000Z'), base, null)).toBe('conflict'));
});

describe('plan files', () => {
  it('round-trips through JSON (download then load)', () => {
    const p = edited('2027-02-01T00:00:00.000Z');
    expect(parsePlanJson(JSON.stringify(p), cat)).toEqual(p);
    expect(parsePlanJson(toRemote(p).data, cat)).toEqual(p);
  });
  it('rejects files that are not plans', () => {
    expect(() => parsePlanJson('{nope', cat)).toThrow(/valid JSON/);
    expect(() => parsePlanJson('{"hello":1}', cat)).toThrow(/plan exported/);
  });
});
