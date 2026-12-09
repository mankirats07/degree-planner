// Holds the plan in React state and caches it in this browser (localStorage), which is also the offline
// copy. Firestore sync (src/sync/useSync.ts) sits on top and uses `replace` to bring in the cloud copy.
import { useCallback, useEffect, useRef, useState } from 'react';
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

/** Something the user did that can be undone, shown in the undo bar. */
export type LastAction = { label: string; id: number };
export type Update = (f: (p: PlanState) => PlanState, label?: string) => void;

const HISTORY = 50;

export function usePlan(cat: Catalog) {
  const [plan, setPlan] = useState<PlanState>(() => load(cat));
  // The current plan and the undo history live in refs so several updates in one tick chain correctly.
  const planRef = useRef(plan);
  const past = useRef<PlanState[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [lastAction, setLastAction] = useState<LastAction | null>(null);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(plan)); } catch { /* ignore */ }
  }, [plan]);

  const commit = useCallback((next: PlanState) => { planRef.current = next; setPlan(next); }, []);

  /** Change the plan (stamps it with the current time). A label shows the undo bar for this change. */
  const update: Update = useCallback((f, label) => {
    const prev = planRef.current;
    const next = { ...f(prev), updatedAt: new Date().toISOString() };
    past.current = [...past.current.slice(1 - HISTORY), prev];
    setCanUndo(true);
    if (label) setLastAction({ label, id: Date.now() });
    commit(next);
  }, [commit]);

  /** Step back one change. Stamped as a new edit so sync sends it to your other devices. */
  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    setCanUndo(past.current.length > 0);
    setLastAction(null);
    commit({ ...prev, updatedAt: new Date().toISOString() });
  }, [commit]);

  /** Swap in a whole plan as-is (cloud copy, keeps its timestamp). Undo history belongs to the old copy, so it is dropped. */
  const replace = useCallback((p: PlanState) => {
    past.current = [];
    setCanUndo(false);
    setLastAction(null);
    commit(p);
  }, [commit]);

  const reset = useCallback(() => update(() => initialPlan(cat), 'Reset to your record'), [cat, update]);
  const dismissAction = useCallback(() => setLastAction(null), []);
  return { plan, update, replace, reset, undo, canUndo, lastAction, dismissAction };
}
