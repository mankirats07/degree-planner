// Holds the plan in React state and caches it in this browser (localStorage), which is also the offline
// copy. Firestore sync (src/sync/useSync.ts) sits on top and uses `replace` to bring in the cloud copy.
import { useCallback, useEffect, useState } from 'react';
import type { Catalog } from '../model/catalog';
import { initialPlan, upgradePlan, type PlanState } from '../plan/state';

const KEY = 'degree-planner/plan/v1';

function load(cat: Catalog): PlanState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as PlanState;
      if (p.version === 1) return upgradePlan(p, cat);
    }
  } catch { /* private mode or blocked storage: start fresh */ }
  return initialPlan(cat);
}

/** Read a plan from exported JSON text. Throws a readable error if it isn't one. */
export function parsePlanJson(text: string, cat: Catalog): PlanState {
  let p: unknown;
  try { p = JSON.parse(text); } catch { throw new Error("That file isn't valid JSON."); }
  const o = p as Partial<PlanState>;
  if (!o || typeof o !== 'object' || o.version !== 1 || typeof o.at !== 'object') throw new Error("That file isn't a plan exported from this app.");
  return upgradePlan(o as PlanState, cat);
}

export function usePlan(cat: Catalog) {
  const [plan, setPlan] = useState<PlanState>(() => load(cat));
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(plan)); } catch { /* ignore */ }
  }, [plan]);
  /** Change the plan (stamps it with the current time). */
  const update = useCallback((f: (p: PlanState) => PlanState) => setPlan(p => ({ ...f(p), updatedAt: new Date().toISOString() })), []);
  /** Swap in a whole plan as-is (cloud copy, keeps its timestamp). */
  const replace = useCallback((p: PlanState) => setPlan(p), []);
  const reset = useCallback(() => setPlan(initialPlan(cat)), [cat]);
  return { plan, update, replace, reset };
}
