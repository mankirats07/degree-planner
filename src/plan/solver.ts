// AUTO-PLANNER — fills the open terms with every course still to take.
//
// Hard constraints: prerequisites (earlier term), co-requisites (earlier or same term), season offered,
//   credit hours earned before the term (minCH), courses per term (min..max), credit-hour cap,
//   a real clash-free section choice in every term, pinned courses/sections, co-op terms blocked.
// Objective, in order: 1) finish as early as possible, 2) high-priority courses early, 3) balanced terms.
//
// HOW IT WORKS
// Phase 1 (exact): for finish terms in order (earliest first), a depth-first search fills one term at a
//   time, choosing which eligible courses go in it. It is exact, so "no plan finishes by X" is a proof,
//   not a guess. Strong pruning keeps it fast:
//     · earliest/latest term per course (prerequisite chains + seasons): if earliest > latest, dead end;
//       a course whose latest term is NOW must go in this term
//     · bin-packing bound: remaining courses must fit the remaining terms' course and credit-hour caps
//     · failed (term, courses-placed) states are remembered and never re-explored
//   Courses are tried in priority order, so the first plan found already takes important courses early.
// Phase 2 (polish): simulated annealing over move/swap of courses between terms, never breaking a rule
//   and never finishing later, to improve objectives 2 and 3.
//
// The clash check per term is solveTerm() in src/sched/sections.ts (cached).
import { Catalog } from '../model/catalog';
import { nextTerm, seasonOf } from '../model/terms';
import { isTimed, solveTerm, type Pins } from '../sched/sections';
import { activeCourses, DONE, kindOf, weightOf, type PlanState } from './state';
import { rankCourses } from './priority';

export interface SolveOptions {
  /** Summer terms the planner may use (only courses marked "summer" go in them). */
  summers: string[];
  /** Most courses in one Summer term. */
  summerMax?: number;
  /** Last term to consider. */
  horizon?: string;
  /** First term the planner may fill (default: the term after the last one in me.json). */
  firstTerm?: string;
  /** Courses to keep exactly where they are (besides done, in-progress, registered, pinned and co-op). */
  keep?: string[];
  /** Stop searching after this long. */
  timeLimitMs?: number;
  /** Time reserved for phase 2 (polish), taken out of timeLimitMs. */
  polishMs?: number;
  /** Seed for the random polish. */
  seed?: number;
}

export interface SolveResult {
  status: 'ok' | 'infeasible' | 'timeout';
  /** The full plan placement (done + fixed + planned). */
  at: Record<string, string>;
  /** Last term with a course. */
  finish: string | null;
  /** True if every earlier finish was proven impossible (so this is the earliest possible). */
  proven: boolean;
  /** Finish terms proven impossible. */
  impossible: string[];
  stats: { nodes: number; ms: number; polishMoves: number };
  /** Plain-language note when something went wrong. */
  note?: string;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
class Timeout extends Error {}

/** The term after the latest in-progress/registered term in me.json. */
export function defaultFirstTerm(cat: Catalog): string {
  const last = Object.keys(cat.me.terms).sort().at(-1);
  return last ? nextTerm(last) : '202690';
}

/** Codes a requirement needs for sure (ignores "one of" groups; used only for bounds). */
function mustCodes(r: import('../model/types').Req | undefined): string[] {
  if (!r) return [];
  if (typeof r === 'string') return [r];
  if (Array.isArray(r)) return r.flatMap(mustCodes);
  return [];
}

export function solvePlan(cat: Catalog, plan: PlanState, opt: SolveOptions): SolveResult {
  const t0 = now();
  const timeLimit = opt.timeLimitMs ?? 8000;
  const polishMs = Math.min(opt.polishMs ?? 1500, timeLimit / 3);
  const searchDeadline = t0 + timeLimit - polishMs;
  const S = plan.settings;
  const summerMax = opt.summerMax ?? 2;
  const horizon = opt.horizon ?? '203190';
  const first = opt.firstTerm ?? defaultFirstTerm(cat);
  const keep = new Set(opt.keep ?? []);

  // ---- What is fixed, what is free -----------------------------------------
  const active = activeCourses(cat, plan);
  const fixedAt: Record<string, string> = {};
  for (const [c, t] of Object.entries(plan.at)) {
    if (t === DONE || t < first || plan.pins[t]?.[c] || cat.courses[c]?.coop || keep.has(c)) fixedAt[c] = t;
  }
  const free = active.filter(c => !fixedAt[c]);

  // ---- Terms the planner may use --------------------------------------------
  const terms: string[] = [];
  for (let t = first; t <= horizon; t = nextTerm(t)) {
    const fixedHere = Object.values(fixedAt).includes(t);
    if (seasonOf(t) === 'S' && !opt.summers.includes(t) && !fixedHere) continue;
    terms.push(t);
  }
  const T = terms.length;
  const tIndex = new Map(terms.map((t, i) => [t, i]));
  const isSummer = terms.map(t => seasonOf(t) === 'S');
  const coopTerm = terms.map(t => Object.entries(fixedAt).some(([c, x]) => x === t && cat.courses[c]?.coop));
  /** Fixed courses sitting in each open term (pinned, kept), and their totals. */
  const fixedIn = terms.map(t => Object.keys(fixedAt).filter(c => fixedAt[c] === t && !cat.courses[c]?.coop));
  const fixedCount = fixedIn.map(l => l.length);
  const fixedCH = fixedIn.map(l => l.reduce((s, c) => s + cat.course(c).ch, 0));
  /** Index of a fixed placement: done = -2, before the first open term = -1. */
  const fixedIdx = new Map<string, number>();
  for (const [c, t] of Object.entries(fixedAt)) fixedIdx.set(c, t === DONE ? -2 : t < first ? -1 : (tIndex.get(t) ?? -1));
  const earnedFixedBefore = (i: number) => {
    let s = 0;
    for (const [c, k] of fixedIdx) if (k < i) s += cat.courses[c]?.ch ?? 0;
    return s;
  };
  const fixedEarned = Array.from({ length: T + 1 }, (_, i) => earnedFixedBefore(i));

  // ---- Free course facts -----------------------------------------------------
  const n = free.length;
  const fIndex = new Map(free.map((c, i) => [c, i]));
  const info = free.map(code => {
    const c = cat.course(code);
    const seasons = cat.seasons(code);
    return {
      code, ch: c.ch, minCH: c.minCH ?? 0, pre: c.pre, co: c.co,
      prem: [...new Set(mustCodes(c.pre))], com: [...new Set(mustCodes(c.co))],
      offered: terms.map((t, k) => !coopTerm[k] && (isSummer[k] ? !!c.summer : seasons.includes(seasonOf(t)))),
      summerOK: !!c.summer,
    };
  });
  const priority = Object.fromEntries(rankCourses(cat, plan).map(r => [r.code, r.score]));
  const prio = free.map(c => priority[c] ?? 0);
  // dependents among free courses, and fixed courses in open terms that depend on a free course
  const depPre: number[][] = free.map(() => []), depCo: number[][] = free.map(() => []);
  const fixedDep: { pre: number[]; co: number[] }[] = free.map(() => ({ pre: [], co: [] }));
  info.forEach((x, j) => {
    for (const p of x.prem) { const k = fIndex.get(p); if (k !== undefined) depPre[k].push(j); }
    for (const p of x.com) { const k = fIndex.get(p); if (k !== undefined) depCo[k].push(j); }
  });
  for (const [c, k] of fixedIdx) {
    if (k < 0 || !cat.courses[c]) continue;
    for (const p of mustCodes(cat.course(c).pre)) { const j = fIndex.get(p); if (j !== undefined) fixedDep[j].pre.push(k); }
    for (const p of mustCodes(cat.course(c).co)) { const j = fIndex.get(p); if (j !== undefined) fixedDep[j].co.push(k); }
  }
  // topological order over pre + co edges among free courses (co-requisite loops just get two passes)
  const topo: number[] = [];
  {
    const indeg = info.map(x => [...x.prem, ...x.com].filter(p => fIndex.has(p)).length);
    const q = indeg.map((d, j) => (d === 0 ? j : -1)).filter(j => j >= 0);
    const seen = new Set<number>();
    while (q.length) {
      const j = q.shift()!;
      if (seen.has(j)) continue;
      seen.add(j); topo.push(j);
      for (const d of [...depPre[j], ...depCo[j]]) if (--indeg[d] === 0) q.push(d);
    }
    for (let j = 0; j < n; j++) if (!seen.has(j)) topo.push(j);
  }

  // ---- Placement state ---------------------------------------------------------
  const pos = new Int16Array(n).fill(-1); // term index per free course, -1 = unplaced
  const idxOf = (code: string): number | undefined => {
    const j = fIndex.get(code);
    if (j !== undefined) return pos[j] >= 0 ? pos[j] : undefined;
    if (fixedIdx.has(code)) return fixedIdx.get(code);
    return plan.at[code] === DONE ? -2 : undefined;
  };
  const pinsAt = (k: number): Pins => plan.pins[terms[k]] ?? {};

  // Pairwise "these two can never share term k" (cached per term schedule).
  const pairCache = new Map<string, boolean>();
  const pairClash = (k: number, a: string, b: string) => {
    const t = terms[k];
    if (!isTimed(cat, a, t) || !isTimed(cat, b, t)) return false;
    const key = `${t}|${a < b ? a + '|' + b : b + '|' + a}`;
    let v = pairCache.get(key);
    if (v === undefined) pairCache.set(key, (v = !solveTerm(cat, t, [a, b], pinsAt(k))));
    return v;
  };

  // ---- Bounds ------------------------------------------------------------------
  const est = new Int16Array(n), lst = new Int16Array(n);
  const INF = 999;
  /** Earliest and latest term for every unplaced course, starting at term i, finishing by `end`. False = impossible. */
  function bounds(i: number, end: number): boolean {
    for (let pass = 0; pass < 2; pass++) for (const j of topo) {
      if (pos[j] >= 0) continue;
      let s = i;
      for (const p of info[j].prem) {
        const v = idxOf(p);
        if (v !== undefined) s = Math.max(s, v + 1);
        else { const k = fIndex.get(p); s = k !== undefined ? Math.max(s, pass ? est[k] + 1 : i + 1) : INF; }
      }
      for (const p of info[j].com) {
        const v = idxOf(p);
        if (v !== undefined) s = Math.max(s, v);
        else { const k = fIndex.get(p); s = k !== undefined ? Math.max(s, pass ? est[k] : i) : INF; }
      }
      while (s < T && !info[j].offered[s]) s++;
      est[j] = s >= T ? INF : s;
    }
    for (let pass = 0; pass < 2; pass++) for (let q = topo.length - 1; q >= 0; q--) {
      const j = topo[q];
      if (pos[j] >= 0) continue;
      let s = end;
      for (const d of depPre[j]) if (pos[d] < 0) s = Math.min(s, (pass ? lst[d] : end) - 1);
      for (const d of depCo[j]) if (pos[d] < 0) s = Math.min(s, pass ? lst[d] : end);
      for (const k of fixedDep[j].pre) s = Math.min(s, k - 1);
      for (const k of fixedDep[j].co) s = Math.min(s, k);
      while (s >= i && !info[j].offered[s]) s--;
      lst[j] = s;
    }
    for (let j = 0; j < n; j++) if (pos[j] < 0 && est[j] > lst[j]) return false;
    return packingOK(i, end);
  }

  // Bin-packing bound over credit-hour values: remaining courses must fit the remaining regular terms
  // with at most maxCourses and maxCH each. (Summer-eligible courses are left out when a summer remains.)
  const chValues = [...new Set(info.map(x => x.ch))].sort((a, b) => b - a);
  const binMemo = new Map<string, number>();
  function minBins(v: number[]): number {
    let first = v.findIndex(x => x > 0);
    if (first < 0) return 0;
    const key = v.join(',');
    const m = binMemo.get(key);
    if (m !== undefined) return m;
    let best = INF;
    // every packing has a bin holding an item of the first non-empty type: try all such bin contents
    const x = new Array(v.length).fill(0);
    const rec = (t: number, cnt: number, ch: number) => {
      if (t === v.length) {
        if (x[first] === 0) return;
        const rest = v.map((c, q) => c - x[q]);
        best = Math.min(best, 1 + minBins(rest));
        return;
      }
      for (let k = Math.min(v[t], S.maxCourses - cnt); k >= 0; k--) {
        if (ch + k * chValues[t] > S.maxCH + 1e-9) continue;
        x[t] = k;
        rec(t + 1, cnt + k, ch + k * chValues[t]);
        x[t] = 0;
      }
    };
    rec(0, 0, 0);
    binMemo.set(key, best);
    return best;
  }
  function packingOK(i: number, end: number): boolean {
    let regular = 0, summers = 0;
    const seasonTerms = { F: 0, W: 0 };
    for (let k = i; k <= end; k++) {
      if (coopTerm[k]) continue;
      if (isSummer[k]) summers++; else { regular++; seasonTerms[seasonOf(terms[k]) as 'F' | 'W']++; }
    }
    const v = chValues.map(() => 0);
    const only = { F: 0, W: 0 };
    let left = 0;
    for (let j = 0; j < n; j++) {
      if (pos[j] >= 0) continue;
      left++;
      if (summers && info[j].summerOK) continue;
      v[chValues.indexOf(info[j].ch)]++;
      const se = cat.seasons(info[j].code);
      if (!se.includes('W')) only.F++;
      if (!se.includes('F')) only.W++;
    }
    if (left > regular * S.maxCourses + summers * summerMax) return false;
    if (only.F > seasonTerms.F * S.maxCourses || only.W > seasonTerms.W * S.maxCourses) return false;
    return minBins(v) <= regular;
  }

  // ---- Depth-first search ------------------------------------------------------
  let nodes = 0;
  const failed = new Set<string>();
  const stateKey = (i: number) => { let s = i + ':'; for (let j = 0; j < n; j++) s += pos[j] >= 0 ? '1' : '0'; return s; };
  const earnedBefore = (i: number) => { let s = fixedEarned[i]; for (let j = 0; j < n; j++) if (pos[j] >= 0 && pos[j] < i) s += info[j].ch; return s; };

  /** Rules for one course in term k that depend on other placements (pre, co, minCH). */
  function courseOK(j: number, k: number): boolean {
    const x = info[j];
    if (!Catalog.reqMet(x.pre, c => { const v = idxOf(c); return v !== undefined && v < k; })) return false;
    if (!Catalog.reqMet(x.co, c => { const v = idxOf(c); return v !== undefined && v <= k; })) return false;
    return !x.minCH || earnedBefore(k) >= x.minCH;
  }

  function dfs(i: number, end: number): boolean {
    if (++nodes % 256 === 0 && now() > searchDeadline) throw new Timeout();
    let remaining = 0;
    for (let j = 0; j < n; j++) if (pos[j] < 0) remaining++;
    if (!remaining) return true;
    if (i > end) return false;
    const key = stateKey(i);
    if (failed.has(key)) return false;
    if (!bounds(i, end)) { failed.add(key); return false; }
    if (coopTerm[i]) {
      const ok = dfs(i + 1, end);
      if (!ok) failed.add(key);
      return ok;
    }

    const earned = earnedBefore(i);
    const eligible: number[] = [], forced: number[] = [];
    for (let j = 0; j < n; j++) {
      if (pos[j] >= 0 || est[j] > i || !info[j].offered[i]) continue;
      if (info[j].minCH && earned < info[j].minCH) { if (lst[j] === i) { failed.add(key); return false; } continue; }
      if (!Catalog.reqMet(info[j].pre, c => { const v = idxOf(c); return v !== undefined && v < i; })) continue;
      eligible.push(j);
      if (lst[j] === i) forced.push(j);
    }
    // order: forced first, then by priority (high first)
    eligible.sort((a, b) => (+(lst[b] === i) - +(lst[a] === i)) || prio[b] - prio[a]);

    const summer = isSummer[i];
    const capC = summer ? summerMax : S.maxCourses - fixedCount[i];
    const capCH = S.maxCH - fixedCH[i];
    const minC = summer ? 0 : Math.max(0, S.minCourses - fixedCount[i]);
    const pick: number[] = [];

    // Try subsets: include-before-exclude over the priority order (big, important subsets first).
    const tryFrom = (q: number, ch: number): boolean => {
      const size = pick.length;
      if (q === eligible.length) {
        const final = size === remaining;
        if (size < minC && !final) return false;
        if (!size && !summer && fixedCount[i] === 0 && !final) return false;
        return commit();
      }
      const j = eligible[q];
      const isForced = lst[j] === i;
      // include j
      if (size < capC && ch + info[j].ch <= capCH + 1e-9 &&
          (summer || pick.every(p => !pairClash(i, free[p], free[j]))) &&
          (summer || fixedIn[i].every(f => !pairClash(i, f, free[j])))) {
        pick.push(j);
        if (tryFrom(q + 1, ch + info[j].ch)) return true;
        pick.pop();
      }
      // exclude j (not allowed for a forced course); stop if we can't reach the minimum any more
      if (isForced) return false;
      // skipping a course means this can't be the final term, so the minimum must still be reachable
      if (pick.length + (eligible.length - q - 1) < minC) return false;
      return tryFrom(q + 1, ch);
    };

    const commit = (): boolean => {
      for (const j of pick) pos[j] = i;
      let ok = pick.every(j => courseOK(j, i));
      if (ok && !summer) {
        const codes = [...fixedIn[i], ...pick.map(j => free[j])];
        ok = !!solveTerm(cat, terms[i], codes, pinsAt(i));
      }
      if (ok && dfs(i + 1, end)) return true;
      for (const j of pick) pos[j] = -1;
      return false;
    };

    const ok = tryFrom(0, 0);
    if (!ok) failed.add(key);
    return ok;
  }

  // ---- Phase 1: earliest finish -----------------------------------------------
  const impossible: string[] = [];
  let found = -1, timedOut = false, note: string | undefined;
  // lower bound on the finish: the latest earliest-term of any course
  pos.fill(-1);
  bounds(0, T - 1);
  let startEnd = 0;
  for (let j = 0; j < n; j++) startEnd = Math.max(startEnd, est[j] >= INF ? T : est[j]);
  for (const k of fixedIdx.values()) startEnd = Math.max(startEnd, k);
  if (!n) found = startEnd;
  for (let end = startEnd; end < T && found < 0 && !timedOut; end++) {
    if (isSummer[end] || coopTerm[end]) continue; // a plan ends in a Fall or Winter term
    pos.fill(-1);
    failed.clear();
    try {
      if (dfs(0, end)) found = end;
      else impossible.push(terms[end]);
    } catch (e) {
      if (!(e instanceof Timeout)) throw e;
      timedOut = true;
      note = `Stopped after ${Math.round(timeLimit / 1000)} s while checking ${terms[end]}.`;
    }
  }

  const buildAt = (): Record<string, string> => {
    const at: Record<string, string> = {};
    for (const [c, t] of Object.entries(plan.at)) if (fixedAt[c]) at[c] = t;
    for (let j = 0; j < n; j++) if (pos[j] >= 0) at[free[j]] = terms[pos[j]];
    return at;
  };

  if (found < 0) {
    return {
      status: timedOut ? 'timeout' : 'infeasible', at: plan.at, finish: null, proven: false, impossible,
      stats: { nodes, ms: Math.round(now() - t0), polishMoves: 0 },
      note: note ?? `No plan fits by ${terms.at(-1)} with these settings. Try more courses or credit hours per term, a Summer term, or check the problems on the board.`,
    };
  }

  // ---- Phase 2: polish (priority early, balanced terms) -------------------------
  const polishMoves = polish(found);
  const at = buildAt();
  // Proven earliest: every possible end term before `found` was searched completely and failed.
  // (Ends before startEnd are impossible by the earliest-term bound alone.)
  let tested = 0;
  for (let k = startEnd; k < found; k++) if (!isSummer[k] && !coopTerm[k]) tested++;
  return {
    status: 'ok', at, finish: terms[found] ?? null, proven: impossible.length === tested,
    impossible, stats: { nodes, ms: Math.round(now() - t0), polishMoves },
  };

  // Cost to minimise in phase 2: priority-weighted term index + term imbalance.
  function cost(): number {
    let c = 0;
    const load = new Array(T).fill(0), core = new Array(T).fill(0), cnt = new Array(T).fill(0);
    for (let j = 0; j < n; j++) {
      const k = pos[j];
      c += prio[j] * k;
      load[k] += weightOf(cat, plan, free[j]);
      cnt[k]++;
      if (kindOf(cat, plan, free[j]) === 'core') core[k]++;
    }
    for (let k = 0; k < T; k++) {
      if (isSummer[k] || !cnt[k] && !fixedCount[k]) continue;
      for (const f of fixedIn[k]) load[k] += weightOf(cat, plan, f);
      c += 0.15 * load[k] * load[k];          // heavy terms cost more than light ones (balances load)
      if (core[k] >= 5) c += 3;                 // all-core terms: mix in something lighter
    }
    return c;
  }

  /** Is term k still valid (counts, credit hours, rules, clash-free)? */
  function termOK(k: number, end: number): boolean {
    if (k > end) return false;
    const here: number[] = [];
    for (let j = 0; j < n; j++) if (pos[j] === k) here.push(j);
    const ch = here.reduce((s, j) => s + info[j].ch, 0) + fixedCH[k];
    const cnt = here.length + fixedCount[k];
    if (ch > S.maxCH + 1e-9) return false;
    if (isSummer[k]) { if (here.length > summerMax) return false; }
    else {
      if (cnt > S.maxCourses) return false;
      if (cnt && cnt < S.minCourses && k !== lastUsed()) return false;
    }
    if (here.some(j => !info[j].offered[k])) return false;
    if (!isSummer[k] && !solveTerm(cat, terms[k], [...fixedIn[k], ...here.map(j => free[j])], pinsAt(k))) return false;
    return true;
  }
  function lastUsed() { let m = -1; for (let j = 0; j < n; j++) m = Math.max(m, pos[j]); return m; }
  /** Every course's prerequisite/co-requisite/minCH rules still hold. */
  function rulesOK(): boolean {
    for (let j = 0; j < n; j++) if (!courseOK(j, pos[j])) return false;
    for (const [c, k] of fixedIdx) {
      if (k < 0 || !cat.courses[c] || cat.courses[c].coop) continue;
      const cc = cat.course(c);
      if (!Catalog.reqMet(cc.pre, x => { const v = idxOf(x); return v !== undefined && v < k; })) return false;
      if (!Catalog.reqMet(cc.co, x => { const v = idxOf(x); return v !== undefined && v <= k; })) return false;
    }
    return true;
  }

  function polish(end: number): number {
    if (!n) return 0;
    const start = now();
    const deadline = Math.min(t0 + timeLimit, start + polishMs);
    let seed = opt.seed ?? 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    let cur = cost(), best = cur;
    let bestPos = Int16Array.from(pos);
    let accepted = 0;
    const open = Array.from({ length: end + 1 }, (_, k) => k).filter(k => !coopTerm[k]);
    for (let it = 0; it < 200000; it++) {
      if ((it & 63) === 0 && now() > deadline) break;
      const temp = Math.max(0.05, 4 * (1 - (now() - start) / Math.max(1, deadline - start)));
      const a = Math.floor(rnd() * n);
      const ka = pos[a];
      let b = -1, kb = -1;
      if (rnd() < 0.5) { // swap two courses in different terms
        b = Math.floor(rnd() * n); kb = pos[b];
        if (b === a || kb === ka) continue;
        pos[a] = kb; pos[b] = ka;
      } else { // move one course
        kb = open[Math.floor(rnd() * open.length)];
        if (kb === ka) continue;
        pos[a] = kb;
      }
      const ok = termOK(ka, end) && termOK(pos[a], end) && rulesOK();
      const nc = ok ? cost() : Infinity;
      if (ok && (nc <= cur || rnd() < Math.exp((cur - nc) / temp))) {
        cur = nc; accepted++;
        if (cur < best) { best = cur; bestPos = Int16Array.from(pos); }
      } else {
        pos[a] = ka; if (b >= 0) pos[b] = kb;
      }
    }
    pos.set(bestPos);
    return accepted;
  }
}
