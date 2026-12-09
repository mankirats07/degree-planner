// Web Worker: runs the auto-planner off the main thread so the interface never freezes.
// Message in:  { plan, keep, budgetMs }
// Messages out: { type: 'start', variants } · { type: 'result', result } (one per variant) · { type: 'done' } · { type: 'error', message }
import { catalog } from '../model/load';
import type { PlanState } from './state';
import { runVariant, variantsFor } from './alternatives';

self.onmessage = (e: MessageEvent<{ plan: PlanState; keep: string[]; budgetMs: number }>) => {
  try {
    const { plan, keep, budgetMs } = e.data;
    const variants = variantsFor(catalog, plan);
    self.postMessage({ type: 'start', variants });
    const each = Math.floor(budgetMs / variants.length); // whole run stays within the budget (about 10 s)
    for (const v of variants) self.postMessage({ type: 'result', result: runVariant(catalog, plan, v, each, keep) });
    self.postMessage({ type: 'done' });
  } catch (err) {
    self.postMessage({ type: 'error', message: (err as Error).message });
  }
};
