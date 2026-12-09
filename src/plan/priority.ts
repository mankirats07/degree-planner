// PRIORITY RANKING — which remaining courses to take first, and why.
//
// Score = sum of these points (shown as a breakdown in the app; tweak the numbers in POINTS):
//   critical path   4 per term     longest chain still ahead of the course, in terms (see criticalPaths)
//   downstream      1 per course   everything it unlocks, transitively
//   direct unlocks  0.5 per course courses that list it directly
//   one season only 3              runs only in Fall or only in Winter, so a miss costs a whole year
//   scarcity        3 / 2 / 1 / 0  1 / 2 / 3-4 / 5+ clash-free section combinations (fewer = harder to fit)
import type { Catalog } from '../model/catalog';
import { courseOptions } from '../sched/sections';
import { activeCourses, statuses, type PlanState } from './state';
import { adjacency, courseEdges, reachable } from './graph';
import { seasonOf } from '../model/terms';
import type { Season } from '../model/types';

export const POINTS = { criticalPath: 4, downstream: 1, direct: 0.5, oneSeason: 3, scarcity: [0, 3, 2, 1, 1] };

export type Offering = 'Fall only' | 'Winter only' | 'Fall and Winter' | 'Not offered this year';

export interface Rank {
  code: string;
  direct: number;
  downstream: number;
  /** Terms needed from this course to the end of its longest chain (1 = nothing depends on it). */
  criticalPath: number;
  offering: Offering;
  summer: boolean;
  /** Clash-free section combinations per season in the latest schedule (null = no timetable). */
  options: Partial<Record<Season, number | null>>;
  /** Fewest options in any season it runs (null = no timetable). */
  scarcity: number | null;
  breakdown: { criticalPath: number; downstream: number; direct: number; oneSeason: number; scarcity: number };
  score: number;
}

/**
 * Critical path, in terms, over the courses still to take.
 * A prerequisite adds a term (the dependent must come later); a co-requisite doesn't (same term is fine).
 */
export function criticalPaths(cat: Catalog, remaining: string[]): Record<string, number> {
  const adj = adjacency(courseEdges(cat, remaining));
  const memo: Record<string, number> = {};
  const f = (c: string): number => {
    if (memo[c] !== undefined) return memo[c];
    memo[c] = 1; // guards against a co-requisite loop (A co B, B co A)
    let best = 1;
    for (const e of adj.out.get(c) ?? []) best = Math.max(best, f(e.to) + (e.type === 'pre' ? 1 : 0));
    return (memo[c] = best);
  };
  for (const c of remaining) f(c);
  return memo;
}

/** Courses still to decide on: not done, not in progress, not registered. */
export function remainingCourses(cat: Catalog, p: PlanState): string[] {
  const codes = activeCourses(cat, p);
  const st = statuses(cat, p, codes);
  return codes.filter(c => !['done', 'in-progress', 'registered'].includes(st[c]) && !cat.course(c).coop);
}

export function rankCourses(cat: Catalog, p: PlanState): Rank[] {
  const remaining = remainingCourses(cat, p);
  const adj = adjacency(courseEdges(cat, remaining));
  const cp = criticalPaths(cat, remaining);
  // The latest schedule file of each season, used to count section options.
  const latest: Partial<Record<Season, string>> = {};
  for (const f of cat.scheduleFiles) latest[seasonOf(f.term)] = f.term;

  return remaining.map(code => {
    const c = cat.course(code);
    const seasons = cat.seasons(code).filter(s => s !== 'S');
    const offering: Offering = cat.notOfferedThisYear(code) && !c.noTimetable ? 'Not offered this year'
      : seasons.length === 2 ? 'Fall and Winter' : seasons[0] === 'F' ? 'Fall only' : 'Winter only';
    const options: Rank['options'] = {};
    for (const se of seasons) options[se] = latest[se] ? courseOptions(cat, code, latest[se]!)?.length ?? null : null;
    const counts = Object.values(options).filter((n): n is number => n !== null);
    const scarcity = counts.length ? Math.min(...counts) : null;
    const direct = new Set((adj.out.get(code) ?? []).map(e => e.to)).size;
    const downstream = reachable(adj, code, 'down').size;
    const breakdown = {
      criticalPath: POINTS.criticalPath * (cp[code] - 1),
      downstream: POINTS.downstream * downstream,
      direct: POINTS.direct * direct,
      oneSeason: offering === 'Fall only' || offering === 'Winter only' ? POINTS.oneSeason : 0,
      scarcity: scarcity === null || scarcity === 0 ? 0 : POINTS.scarcity[Math.min(scarcity, 4)],
    };
    const score = Object.values(breakdown).reduce((a, b) => a + b, 0);
    return { code, direct, downstream, criticalPath: cp[code], offering, summer: !!c.summer, options, scarcity, breakdown, score };
  }).sort((a, b) => b.score - a.score);
}
