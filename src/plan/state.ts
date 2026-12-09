// PLAN STATE — everything the user can change, and the only thing that gets saved/synced.
// The data files are the read-only facts; this is "my choices on top of them".
import { Catalog } from '../model/catalog';
import type { Kind } from '../model/types';
import type { Pins } from '../sched/sections';

export const DONE = 'done';

export interface PlanState {
  version: 1;
  /** Where each course sits: a term code, or 'done'. Missing = not placed yet. */
  at: Record<string, string>;
  /** Pinned sections, per term, per course. */
  pins: Record<string, Pins>;
  /** Chosen technical electives. */
  te: string[];
  /** User overrides of heaviness (1-5) and kind. */
  weights: Record<string, number>;
  kinds: Record<string, Kind>;
  /** Summer terms switched on (Summer columns are hidden until you turn them on). */
  summers: string[];
  settings: PlanSettings;
  /** Last change, ISO time (used to pick the newer copy when syncing). */
  updatedAt: string;
}

export interface PlanSettings {
  /** Fewest courses in a Fall/Winter term (a warning, not an error; ignored in the final term). */
  minCourses: number;
  maxCourses: number;
  /** Credit-hour cap per term. */
  maxCH: number;
}

export const DEFAULT_SETTINGS: PlanSettings = { minCourses: 4, maxCourses: 5, maxCH: 18 };

/** A fresh plan from data/me.json: done courses, in-progress and registered terms with their pins. */
export function initialPlan(cat: Catalog): PlanState {
  const at: Record<string, string> = {};
  for (const code of cat.me.done) at[cat.canonical(code)] = DONE;
  const pins: Record<string, Pins> = {};
  for (const [term, t] of Object.entries(cat.me.terms)) {
    for (const tc of t.courses) {
      at[tc.course] = term;
      if (tc.sections?.length) (pins[term] ??= {})[tc.course] = tc.sections;
    }
  }
  return {
    version: 1, at, pins, te: [...cat.program.technicalElectives.defaultPicks], weights: {}, kinds: {},
    summers: [], settings: { ...DEFAULT_SETTINGS }, updatedAt: new Date().toISOString(),
  };
}

/** Fill in fields added after a plan was saved, so old saved plans keep loading. */
export function upgradePlan(p: Partial<PlanState> & { version: 1 }, cat: Catalog): PlanState {
  const base = initialPlan(cat);
  return { ...base, ...p, settings: { ...DEFAULT_SETTINGS, ...p.settings }, summers: p.summers ?? [] } as PlanState;
}

/** Courses the plan must place: every required course plus the chosen electives (and any co-op terms placed). */
export const activeCourses = (cat: Catalog, p: PlanState) =>
  [...cat.requiredWith(p.te), ...cat.program.coop.workTerms.filter(c => p.at[c])];

/** Move a course to a term (or null = back to the unplaced pool). Pins for its old term are dropped. */
export function moveCourse(p: PlanState, code: string, term: string | null): PlanState {
  const at = { ...p.at };
  const old = at[code];
  if (term) at[code] = term; else delete at[code];
  let pins = p.pins;
  if (old && old !== term && p.pins[old]?.[code]) {
    const { [code]: _drop, ...rest } = p.pins[old];
    pins = { ...p.pins, [old]: rest };
  }
  return { ...p, at, pins };
}

/** Set (or clear, with null) the pinned sections of a course in a term. */
export function setPins(p: PlanState, term: string, code: string, sections: string[] | null): PlanState {
  const t = { ...(p.pins[term] ?? {}) };
  if (sections?.length) t[code] = sections; else delete t[code];
  return { ...p, pins: { ...p.pins, [term]: t } };
}

export const weightOf = (cat: Catalog, p: PlanState, code: string) => p.weights[code] ?? cat.course(code).weight;
export const kindOf = (cat: Catalog, p: PlanState, code: string) => p.kinds[code] ?? cat.course(code).kind;

export type Status = 'done' | 'in-progress' | 'registered' | 'planned' | 'available' | 'locked';

export const STATUS_LABEL: Record<Status, string> = {
  'done': 'Done',
  'in-progress': 'In progress',
  'registered': 'Registered next term',
  'planned': 'Planned',
  'available': 'Available now',
  'locked': 'Locked',
};

/**
 * Status of every course, for colouring the graph.
 * "Available now" = not placed yet, but every prerequisite is done, in progress or registered,
 * so it could go in the next open term.
 */
export function statuses(cat: Catalog, p: PlanState, codes: string[]): Record<string, Status> {
  const meTerm = (code: string) => {
    const t = p.at[code];
    return t && cat.me.terms[t]?.courses.some(c => c.course === code) ? cat.me.terms[t].status : null;
  };
  const secured = (code: string) => p.at[code] === DONE || !!meTerm(code);
  const earned = Object.keys(p.at).filter(secured).reduce((s, c) => s + (cat.courses[c]?.ch ?? 0), 0);
  const out: Record<string, Status> = {};
  for (const code of codes) {
    const c = cat.course(code);
    const mt = meTerm(code);
    if (p.at[code] === DONE) out[code] = 'done';
    else if (mt) out[code] = mt;
    else if (p.at[code]) out[code] = 'planned';
    else {
      // A co-requisite may be taken alongside, so it only needs its own prerequisites met.
      const coOk = (x: string) => secured(x) || (!!cat.courses[x] && Catalog.reqMet(cat.course(x).pre, secured));
      const ok = Catalog.reqMet(c.pre, secured) && Catalog.reqMet(c.co, coOk) && (!c.minCH || earned >= c.minCH);
      out[code] = ok ? 'available' : 'locked';
    }
  }
  return out;
}
