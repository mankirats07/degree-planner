// SECTION CHOICE / CLASH CHECK — the heart of the timetable logic.
//
// For each course in a term we list its "options": one section of each type it has
// (lecture + lab, lecture + tutorial, ...), dropping combinations that clash with themselves.
// solveTerm() then does a backtracking search for one option per course with no overlaps.
// Results are cached, because the planner asks the same questions thousands of times.
import type { Catalog } from '../model/catalog';
import type { Section, SectionType } from '../model/types';
import { firstClash, slotText, toSlots, type Slot } from './meetings';

/** Pinned section names per course, e.g. { 'MATH 2130': ['A01', 'B01'] }. */
export type Pins = Record<string, string[]>;

export interface Option {
  course: string;
  sections: Section[];
  slots: Slot[];
}

/** One clash-free section choice for a term (untimed courses are left out). */
export type Choice = Record<string, Option>;

const TYPE_ORDER: SectionType[] = ['lecture', 'lab', 'tutorial'];

// Caches are per Catalog, so loading new data never reuses stale answers.
const optCache = new WeakMap<Catalog, Map<string, Option[] | null>>();
const solveCache = new WeakMap<Catalog, Map<string, Choice | null>>();
const cacheOf = <T>(w: WeakMap<Catalog, Map<string, T>>, cat: Catalog) => {
  let m = w.get(cat);
  if (!m) w.set(cat, (m = new Map()));
  return m;
};

/** Does the course need a timetable check in this term? (Summer and slot courses don't.) */
export function isTimed(cat: Catalog, code: string, term: string): boolean {
  const c = cat.courses[code];
  return !!c && !c.noTimetable && !c.firstYear && !!cat.scheduleFor(term);
}

/**
 * All clash-free section combinations for one course in a term.
 * null  = no timetable to check (summer, slot course, ...).
 * []    = the course can't be taken: no sections, or the pin matches nothing.
 */
export function courseOptions(cat: Catalog, code: string, term: string, pin?: string[]): Option[] | null {
  if (!isTimed(cat, code, term)) return null;
  const ref = cat.scheduleFor(term)!;
  const key = `${ref.file.term}|${code}|${pin?.join(',') ?? ''}`;
  const cache = cacheOf(optCache, cat);
  if (cache.has(key)) return cache.get(key)!;

  const secs = ref.file.sections.filter(s => s.course === code);
  const groups = TYPE_ORDER.map(t => secs.filter(s => s.type === t)).filter(g => g.length);
  // Cartesian product: one section from each type.
  let combos: Section[][] = [[]];
  for (const g of groups) combos = combos.flatMap(c => g.map(s => [...c, s]));
  const out: Option[] = [];
  for (const sections of combos) {
    if (!sections.length) continue;
    if (pin?.length && !pin.every(p => sections.some(s => s.section === p))) continue;
    const slots = toSlots(sections.flatMap(s => s.meetings));
    if (selfClash(slots)) continue;
    out.push({ course: code, sections, slots });
  }
  cache.set(key, out);
  return out;
}

function selfClash(slots: Slot[]): boolean {
  for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
    const a = slots[i], b = slots[j];
    if (a.day === b.day && a.start < b.end && b.start < a.end) return true;
  }
  return false;
}

/**
 * Find one clash-free choice of sections for all timed courses in `codes`, or null if none exists.
 * Backtracking, trying the course with the fewest options first (fails fast on tight courses).
 */
export function solveTerm(cat: Catalog, term: string, codes: string[], pins: Pins = {}): Choice | null {
  const timed = codes.filter(c => isTimed(cat, c, term)).sort();
  const ref = cat.scheduleFor(term);
  const key = `${ref?.file.term}|${term}|${timed.map(c => c + (pins[c] ? ':' + pins[c].join(',') : '')).join(';')}`;
  const cache = cacheOf(solveCache, cat);
  if (cache.has(key)) return cache.get(key)!;

  const lists = timed.map(c => courseOptions(cat, c, term, pins[c])!);
  let result: Choice | null = null;
  if (lists.every(l => l.length)) {
    const order = lists.map((_, i) => i).sort((a, b) => lists[a].length - lists[b].length);
    const pick: Option[] = [];
    const go = (k: number): boolean => {
      if (k === order.length) return true;
      for (const o of lists[order[k]]) {
        if (pick.every(p => !firstClash(p.slots, o.slots))) {
          pick.push(o);
          if (go(k + 1)) return true;
          pick.pop();
        }
      }
      return false;
    };
    if (go(0)) result = Object.fromEntries(pick.map(p => [p.course, p]));
  }
  cache.set(key, result);
  return result;
}

/** How many clash-free section combinations a course has in a term (section scarcity). */
export const optionCount = (cat: Catalog, code: string, term: string, pin?: string[]) =>
  courseOptions(cat, code, term, pin)?.length ?? null;

export interface ClashReport {
  /** Courses that can't be scheduled at all (no sections, or a pin that matches nothing). */
  impossible: string[];
  /** Pairs that overlap in every combination, with the most common overlapping time. */
  pairs: { a: string; b: string; where: string }[];
  /** If no single pair is to blame: the smallest group of courses that can't fit together. */
  group: string[] | null;
}

/** Explain WHY a term has no clash-free choice, in terms a person can act on. */
export function explainClash(cat: Catalog, term: string, codes: string[], pins: Pins = {}): ClashReport {
  const timed = codes.filter(c => isTimed(cat, c, term));
  const impossible = timed.filter(c => courseOptions(cat, c, term, pins[c])!.length === 0);
  const ok = timed.filter(c => !impossible.includes(c));
  const pairs: ClashReport['pairs'] = [];
  for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) {
    const a = ok[i], b = ok[j];
    if (!solveTerm(cat, term, [a, b], pins)) pairs.push({ a, b, where: commonClash(cat, term, a, b, pins) });
  }
  let group: string[] | null = null;
  if (!pairs.length && !impossible.length && !solveTerm(cat, term, ok, pins)) {
    // Drop courses one at a time while the rest still can't fit: what's left is a minimal clashing group.
    let g: string[] = [...ok];
    for (const c of ok) {
      const rest: string[] = g.filter(x => x !== c);
      if (!solveTerm(cat, term, rest, pins)) g = rest;
    }
    group = g;
  }
  return { impossible, pairs, group };
}

/** The overlap that shows up most often across every section combination of a and b. */
function commonClash(cat: Catalog, term: string, a: string, b: string, pins: Pins): string {
  const count = new Map<string, number>();
  for (const x of courseOptions(cat, a, term, pins[a])!) for (const y of courseOptions(cat, b, term, pins[b])!) {
    const c = firstClash(x.slots, y.slots);
    if (c) {
      const text = `${slotText(c[0])} (${a}) vs ${slotText(c[1])} (${b})`;
      count.set(text, (count.get(text) ?? 0) + 1);
    }
  }
  return [...count.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] ?? 'every combination overlaps';
}

/** Plain-language lines for a ClashReport. */
export function clashSentences(r: ClashReport): string[] {
  return [
    ...r.impossible.map(c => `${c} has no section that fits (not offered this term, or the pinned section doesn't exist).`),
    ...r.pairs.map(p => `${p.a} and ${p.b} clash in every section combination: ${p.where}.`),
    ...(r.group ? [`${r.group.join(', ')} can't all fit together, although each pair does.`] : []),
  ];
}
