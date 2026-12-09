// OFFICIAL MODEL PROGRAMS — the department's 5-year Model A, Model B and 4-year model (data/program.json),
// laid over the real terms from Fall 2026 and checked against the real 2026-27 timetable.
//
// Each model term is checked with the same termReport() as your own plan, with the course and
// credit-hour caps switched off (the models set their own load). "TE" slots are filled with your
// chosen electives, picking one offered in that season where possible.
import type { Catalog } from '../model/catalog';
import { nextTerm, seasonOf } from '../model/terms';
import type { ModelProgram } from '../model/types';
import { DONE, type PlanState } from './state';
import { courseIssues, termReport, type Issue, type TermReport } from './termCheck';
import { isTimed, solveTerm } from '../sched/sections';

export interface ModelTerm { term: string; codes: string[]; report: TermReport; breaks: Issue[] }
export interface ModelCheck {
  key: string;
  label: string;
  terms: ModelTerm[];
  /** Where the model puts each course (TE slots resolved to your electives). */
  at: Record<string, string>;
  /** TE slot -> elective chosen for it, per term. */
  teFill: { term: string; course: string | null }[];
  /** Required courses the model doesn't list (taken as done in its first year). */
  assumedDone: string[];
  breakCount: number;
}

/** The model keys in program.json (A, B, Y4, ...). */
export function modelKeys(cat: Catalog): { key: string; label: string }[] {
  return Object.entries(cat.program.models)
    .filter(([, v]) => typeof v === 'object')
    .map(([key, v]) => ({ key, label: (v as ModelProgram).label }));
}

/** Regular (Fall/Winter) terms starting at `start`. */
function regularTerms(start: string, count: number): string[] {
  const out: string[] = [];
  for (let t = start; out.length < count; t = nextTerm(t)) if (seasonOf(t) !== 'S') out.push(t);
  return out;
}

/**
 * A PlanState that follows the model exactly (first year done, no pins, no load caps).
 * Required courses the model doesn't list are taken as done in first year (`assumedDone`).
 * Each "TE" slot gets the first of your electives that fits there: offered that season,
 * prerequisites met by the model's earlier terms, and no clash with the term's courses.
 */
export function modelPlan(cat: Catalog, p: PlanState, key: string): { plan: PlanState; teFill: ModelCheck['teFill']; assumedDone: string[] } {
  const model = cat.program.models[key] as ModelProgram;
  const terms = regularTerms(cat.program.models.startsAt, model.terms.length);
  const at: Record<string, string> = {};
  for (const [c, x] of Object.entries(cat.courses)) if (x.firstYear) at[c] = DONE;
  const listed = new Set(model.terms.flat());
  const assumedDone = cat.program.required.filter(c => !listed.has(c) && !cat.courses[c].firstYear);
  for (const c of assumedDone) at[c] = DONE;
  model.terms.forEach((row, i) => { for (const c of row) if (c !== 'TE') at[c] = terms[i]; });

  const base: PlanState = { ...p, at, pins: {}, summers: [], te: [], settings: { minCourses: 0, maxCourses: 99, maxCH: 99 } };
  const teFill: ModelCheck['teFill'] = [];
  const unused = [...p.te];
  model.terms.forEach((row, i) => {
    const t = terms[i];
    for (const c of row) {
      if (c !== 'TE') continue;
      const here = Object.keys(at).filter(x => at[x] === t);
      const fitsBefore = !!solveTerm(cat, t, here);
      const k = unused.findIndex(e => {
        if (!cat.seasons(e).includes(seasonOf(t))) return false;
        const trial = { ...base, at: { ...at, [e]: t }, te: [...base.te, e] };
        if (courseIssues(cat, trial, e, t).some(x => x.severity === 'error')) return false;
        return !fitsBefore || !isTimed(cat, e, t) || !!solveTerm(cat, t, [...here, e]);
      });
      const pick = k >= 0 ? unused.splice(k, 1)[0] : null;
      if (pick) { at[pick] = t; base.te.push(pick); }
      teFill.push({ term: t, course: pick });
    }
  });
  return { plan: { ...base, at }, teFill, assumedDone };
}

/** Check a model against the real timetable: what breaks, term by term. */
export function checkModel(cat: Catalog, p: PlanState, key: string): ModelCheck {
  const model = cat.program.models[key] as ModelProgram;
  const { plan, teFill, assumedDone } = modelPlan(cat, p, key);
  const terms = regularTerms(cat.program.models.startsAt, model.terms.length).map(term => {
    const report = termReport(cat, plan, term);
    // Timetable and rule breaks only: drop "forecast" notes and waiver reminders.
    const breaks: Issue[] = report.issues.filter(i => i.severity === 'error' || (i.kind === 'season' && i.severity === 'warning'));
    const empty = teFill.filter(f => f.term === term && !f.course).length;
    if (empty) breaks.push({
      kind: 'clash', severity: 'error',
      text: `${empty === 1 ? 'A technical-elective slot' : `${empty} technical-elective slots`} can't be filled: none of your remaining electives is offered then with its prerequisites done and no clash.`,
    });
    return { term, codes: report.codes, report, breaks };
  });
  return {
    key, label: model.label, terms, at: plan.at, teFill, assumedDone,
    breakCount: terms.reduce((s, t) => s + t.breaks.filter(b => b.severity === 'error').length, 0),
  };
}
