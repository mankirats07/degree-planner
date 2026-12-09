// TERM VALIDATION — checks one term of the plan and explains each problem in plain words.
// Used live by the term board, and by the auto-planner to judge its plans.
//
// Checks, per course:   prerequisite finished earlier · co-requisite earlier or same term ·
//                       offered that season · credit hours earned before the term
// Checks, per term:     too many courses / credit hours · too few courses (warning) ·
//                       co-op work term alone · a clash-free choice of sections exists
import { Catalog } from '../model/catalog';
import { nextTerm, seasonOf, SEASON_NAME, termLabel } from '../model/terms';
import { clashSentences, explainClash, isTimed, solveTerm, type Choice } from '../sched/sections';
import { activeCourses, DONE, weightOf, kindOf, type PlanState } from './state';
import type { Kind } from '../model/types';

export type IssueKind = 'pre' | 'co' | 'season' | 'minCH' | 'load' | 'count' | 'clash' | 'coop' | 'forecast';

export interface Issue {
  kind: IssueKind;
  /** The course the issue is about (absent for whole-term issues). */
  course?: string;
  severity: 'error' | 'warning';
  text: string;
}

export interface TermReport {
  term: string;
  codes: string[];
  ch: number;
  weight: number;
  /** Total weight per kind, for the balance bar. */
  mix: Partial<Record<Kind, number>>;
  issues: Issue[];
  /** A clash-free section choice: for all timed courses if one exists, otherwise for as many as fit. */
  choice: Choice;
  /** True when every timed course got a section. */
  fits: boolean;
  /** Where the times come from: published, forecast, or none (Summer). */
  source: string;
  forecast: boolean;
  isCoop: boolean;
}

/** Position of a placement in time: 'done' is before every term. */
const order = (t: string | undefined) => (t === DONE ? '000000' : t);

/** Courses placed in a term, in priority-free stable order. */
export function coursesIn(cat: Catalog, p: PlanState, term: string): string[] {
  return activeCourses(cat, p).filter(c => p.at[c] === term);
}

/** Credit hours earned before a term starts (everything done or in an earlier term). */
export function earnedBefore(cat: Catalog, p: PlanState, term: string): number {
  return Object.entries(p.at).reduce((s, [c, t]) => s + (order(t)! < term ? (cat.courses[c]?.ch ?? 0) : 0), 0);
}

/** Problems with one course sitting in `term`. */
export function courseIssues(cat: Catalog, p: PlanState, code: string, term: string): Issue[] {
  const c = cat.course(code);
  const out: Issue[] = [];
  const before = (x: string) => { const t = order(p.at[x]); return !!t && t < term; };
  const byThen = (x: string) => { const t = order(p.at[x]); return !!t && t <= term; };

  for (const m of Catalog.reqMissing(c.pre, before)) {
    const where = /^one of/.test(m) ? '' : p.at[m] === term ? ' (it is in this same term)' : p.at[m] ? ` (it is in ${termLabel(p.at[m])})` : ' (not planned yet)';
    out.push({ kind: 'pre', course: code, severity: 'error', text: `${code} needs ${m} finished in an earlier term${where}.` });
  }
  for (const m of Catalog.reqMissing(c.co, byThen)) {
    const where = /^one of/.test(m) ? '' : p.at[m] ? ` (it is in ${termLabel(p.at[m])})` : ' (not planned yet)';
    out.push({ kind: 'co', course: code, severity: 'error', text: `${code} needs ${m} earlier or in the same term${where}.` });
  }
  const se = seasonOf(term);
  const seasons = cat.seasons(code);
  if (!seasons.includes(se)) {
    const runs = seasons.filter(s => s !== 'S').map(s => SEASON_NAME[s]);
    out.push({
      kind: 'season', course: code, severity: 'error',
      text: se === 'S' ? `${code} isn't marked as a Summer course (add "summer": true in courses.json if it is).`
        : `${code} isn't offered in ${SEASON_NAME[se]}${runs.length ? ` — it runs in ${runs.join(' and ')} only` : ''}.`,
    });
  } else if (c.kind === 'te' && cat.notOfferedThisYear(code)) {
    out.push({ kind: 'season', course: code, severity: 'warning', text: `${code} isn't offered this year, so its season and times are unknown.` });
  }
  if (c.minCH) {
    const have = earnedBefore(cat, p, term);
    if (have < c.minCH) out.push({ kind: 'minCH', course: code, severity: 'error', text: `${code} needs ${c.minCH} credit hours earned before the term; you'll have ${have}.` });
  }
  if (c.waiver) out.push({ kind: 'pre', course: code, severity: 'warning', text: `${code} needs a department waiver (MECH 3550 is cancelled).` });
  return out;
}

/** Is this the last term with anything in it? (The minimum-courses rule doesn't apply to the final term.) */
function isFinalTerm(cat: Catalog, p: PlanState, term: string): boolean {
  return !activeCourses(cat, p).some(c => { const t = p.at[c]; return t && t !== DONE && t > term; });
}

export function termReport(cat: Catalog, p: PlanState, term: string): TermReport {
  const codes = coursesIn(cat, p, term);
  const ch = codes.reduce((s, c) => s + cat.course(c).ch, 0);
  const mix: TermReport['mix'] = {};
  let weight = 0;
  for (const c of codes) {
    const w = weightOf(cat, p, c);
    weight += w;
    const k = kindOf(cat, p, c);
    mix[k] = (mix[k] ?? 0) + w;
  }
  const issues: Issue[] = codes.flatMap(c => courseIssues(cat, p, c, term));
  const se = seasonOf(term);
  const coop = codes.filter(c => cat.course(c).coop);
  const study = codes.filter(c => !cat.course(c).coop);
  const S = p.settings;

  if (coop.length && study.length) issues.push({ kind: 'coop', severity: 'error', text: `${coop[0]} is a co-op work term, which takes the whole term. Move ${study.join(', ')} elsewhere.` });
  if (coop.length > 1) issues.push({ kind: 'coop', severity: 'error', text: `Only one co-op work term fits in a term.` });
  if (ch > S.maxCH) issues.push({ kind: 'load', severity: 'error', text: `${ch} credit hours is over your ${S.maxCH}-hour cap.` });
  if (study.length > S.maxCourses) issues.push({ kind: 'count', severity: 'error', text: `${study.length} courses is more than your maximum of ${S.maxCourses}.` });
  if (se !== 'S' && study.length && study.length < S.minCourses && !coop.length && !cat.me.terms[term] && !isFinalTerm(cat, p, term))
    issues.push({ kind: 'count', severity: 'warning', text: `Only ${study.length} course${study.length === 1 ? '' : 's'}; your minimum is ${S.minCourses}.` });

  // Clash check: find a clash-free set of sections, honouring pins.
  const pins = p.pins[term] ?? {};
  const timed = study.filter(c => isTimed(cat, c, term));
  let choice = solveTerm(cat, term, timed, pins);
  const fits = !!choice;
  if (!choice) {
    for (const s of clashSentences(explainClash(cat, term, timed, pins))) issues.push({ kind: 'clash', severity: 'error', text: s });
    if (!issues.some(i => i.kind === 'clash')) issues.push({ kind: 'clash', severity: 'error', text: 'No clash-free combination of sections exists for these courses.' });
    // Still show what we can: drop courses from the end until the rest fit.
    const keep = [...timed];
    while (keep.length && !(choice = solveTerm(cat, term, keep, pins))) keep.pop();
  }
  const ref = cat.scheduleFor(term);
  if (ref?.forecast && timed.length) issues.push({ kind: 'forecast', severity: 'warning', text: `Times are a forecast from ${termLabel(ref.file.term)}; the real ${termLabel(term)} schedule isn't out yet.` });

  return {
    term, codes, ch, weight, mix, issues, choice: choice ?? {}, fits,
    source: cat.scheduleSource(term), forecast: !!ref?.forecast, isCoop: coop.length > 0,
  };
}

/**
 * The terms shown on the board: from the first term in me.json to Winter 2031 (or later if something
 * is planned later), with Summer terms only when switched on or holding a course.
 */
export function boardTerms(cat: Catalog, p: PlanState, horizon = '203110'): string[] {
  const placed = Object.values(p.at).filter(t => t !== DONE);
  const first = [...Object.keys(cat.me.terms), ...placed].sort()[0] ?? '202690';
  const last = [horizon, ...placed].sort().at(-1)!;
  const out: string[] = [];
  for (let t = first; t <= last; t = nextTerm(t)) {
    if (seasonOf(t) === 'S' && !p.summers.includes(t) && !placed.includes(t)) continue;
    out.push(t);
  }
  return out;
}

/** Every summer term between the first board term and the horizon (for the "add Summer" toggles). */
export function summerTerms(cat: Catalog, p: PlanState, horizon = '203110'): string[] {
  const first = Object.keys(cat.me.terms).sort()[0] ?? '202690';
  const out: string[] = [];
  for (let t = first; t <= horizon; t = nextTerm(t)) if (seasonOf(t) === 'S') out.push(t);
  void p;
  return out;
}

/** The last term holding an active course, or null if anything is still unplaced. */
export function graduationTerm(cat: Catalog, p: PlanState): string | null {
  let last = '';
  for (const c of activeCourses(cat, p)) {
    const t = p.at[c];
    if (!t) return null;
    if (t !== DONE && t > last) last = t;
  }
  return last || null;
}
