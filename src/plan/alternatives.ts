// ALTERNATIVE PLANS — the planner runs a few variants so you can compare finish dates side by side,
// e.g. "No summer course" vs "With Summer 2027 (MATH 2132)".
import type { Catalog } from '../model/catalog';
import { seasonOf, termLabel } from '../model/terms';
import { activeCourses, DONE, type PlanSettings, type PlanState } from './state';
import { defaultFirstTerm, solvePlan, type SolveResult } from './solver';

export interface Variant {
  id: string;
  label: string;
  summers: string[];
  /** Overrides of the plan's settings for this variant. */
  settings?: Partial<PlanSettings>;
}

export interface VariantResult extends SolveResult { variant: Variant }

/** Courses that could go in a Summer term (marked "summer" and not done/fixed yet). */
function summerCandidates(cat: Catalog, p: PlanState): string[] {
  return activeCourses(cat, p).filter(c => cat.course(c).summer && (!p.at[c] || p.at[c] >= defaultFirstTerm(cat)) && p.at[c] !== DONE);
}

/** The 2–3 variants to compare. */
export function variantsFor(cat: Catalog, p: PlanState): Variant[] {
  const first = defaultFirstTerm(cat);
  const firstSummer = seasonOf(first) === 'S' ? first : `${+first.slice(0, 4) + 1}50`;
  const sc = summerCandidates(cat, p);
  const out: Variant[] = [{ id: 'none', label: 'No summer course', summers: [] }];
  if (sc.length) out.push({ id: 'summer1', label: `With ${termLabel(firstSummer)} (${sc.join(', ')})`, summers: [firstSummer] });
  const mine = [...p.summers].sort();
  if (mine.length && mine.join() !== firstSummer) out.push({ id: 'mine', label: `Your Summer terms (${mine.map(termLabel).join(', ')})`, summers: mine });
  else out.push({ id: 'lighter', label: `Lighter: at most ${Math.max(p.settings.minCourses, p.settings.maxCourses - 1)} courses a term`, summers: sc.length ? [firstSummer] : [], settings: { maxCourses: Math.max(p.settings.minCourses, p.settings.maxCourses - 1) } });
  return out.slice(0, 3);
}

/** Run one variant (used by the worker and the tests). */
export function runVariant(cat: Catalog, p: PlanState, v: Variant, timeLimitMs: number, keep: string[] = []): VariantResult {
  const plan = { ...p, settings: { ...p.settings, ...v.settings } };
  const r = solvePlan(cat, plan, { summers: v.summers, timeLimitMs, polishMs: Math.min(1200, timeLimitMs / 3), keep });
  return { ...r, variant: v };
}
