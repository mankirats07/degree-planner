// PLANNER tab: one button fills the remaining terms, showing 2–3 alternative plans side by side.
// The search runs in a Web Worker (src/plan/solver.worker.ts) and stops within about 10 seconds.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Catalog } from '../model/catalog';
import { seasonOf, termLabel, termRange } from '../model/terms';
import { DONE, moveCourse, type PlanState } from '../plan/state';
import type { Variant, VariantResult } from '../plan/alternatives';
import { defaultFirstTerm } from '../plan/solver';
import { coursesIn } from '../plan/termCheck';

const BUDGET_MS = 9500;

interface Props {
  cat: Catalog;
  plan: PlanState;
  update: (f: (p: PlanState) => PlanState, label?: string) => void;
  onApplied: () => void;
}

export function Planner({ cat, plan, update, onApplied }: Props) {
  const [running, setRunning] = useState(false);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [results, setResults] = useState<VariantResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [keepPlaced, setKeepPlaced] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  const first = defaultFirstTerm(cat);
  /** Courses you placed by hand in open terms (kept if you tick the box). */
  const placedByHand = Object.entries(plan.at).filter(([c, t]) => t !== DONE && t >= first && !cat.courses[c]?.coop).map(([c]) => c);
  const coopTerms = cat.program.coop.workTerms.filter(c => plan.at[c]).map(c => ({ code: c, term: plan.at[c] }));
  const nextCoop = cat.program.coop.workTerms.find(c => !plan.at[c]);
  const futureTerms = useMemo(() => termRange(first, '203190').filter(t => seasonOf(t) !== 'S' || true), [first]);

  function run() {
    worker.current?.terminate();
    const w = new Worker(new URL('../plan/solver.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    setRunning(true); setResults([]); setVariants([]); setError(null); setElapsed(0);
    const t0 = performance.now();
    const tick = setInterval(() => setElapsed(Math.round((performance.now() - t0) / 1000)), 500);
    const stop = () => { clearInterval(tick); setRunning(false); w.terminate(); };
    w.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type === 'start') setVariants(m.variants);
      else if (m.type === 'result') setResults(r => [...r, m.result]);
      else if (m.type === 'done') stop();
      else if (m.type === 'error') { setError(m.message); stop(); }
    };
    w.onerror = e => { setError(e.message || 'The planner crashed.'); stop(); };
    w.postMessage({ plan, keep: keepPlaced ? placedByHand : [], budgetMs: BUDGET_MS });
  }

  function apply(r: VariantResult) {
    update(p => ({
      ...p,
      at: r.at,
      summers: [...new Set([...p.summers.filter(s => Object.values(r.at).includes(s)), ...r.variant.summers.filter(s => Object.values(r.at).includes(s))])],
      settings: { ...p.settings, ...r.variant.settings },
    }), `Applied “${r.variant.label}”`);
    onApplied();
  }

  return (
    <div className="planner">
      <section className="planner-controls">
        <h2>Auto-plan my remaining terms</h2>
        <p className="muted small">
          Fills {termLabel(first)} onward. Keeps done, in-progress, registered, pinned and co-op courses where they are.
          Hard rules: prerequisites, co-requisites, seasons, {plan.settings.minCourses}–{plan.settings.maxCourses} courses and at most {plan.settings.maxCH} credit hours a term,
          and a real clash-free set of sections. Then: finish as early as possible, important courses early, balanced terms.
        </p>
        <label className="check"><input type="checkbox" checked={keepPlaced} onChange={e => setKeepPlaced(e.target.checked)} /> Keep the {placedByHand.length} course{placedByHand.length === 1 ? '' : 's'} I've placed by hand</label>

        <div className="coop">
          <span className="small"><b>Co-op work terms</b> (block a whole term):</span>
          {coopTerms.map(c => (
            <span key={c.code} className="chip">{c.code} · {termLabel(c.term)} <button className="x" aria-label={`Remove ${c.code}`} onClick={() => update(p => moveCourse(p, c.code, null), `Removed co-op ${c.code}`)}>✕</button></span>
          ))}
          {nextCoop && (
            <select value="" onChange={e => e.target.value && update(p => moveCourse(p, nextCoop, e.target.value), `Added co-op ${nextCoop} in ${termLabel(e.target.value)}`)} aria-label="Add a co-op work term">
              <option value="">+ Add work term…</option>
              {futureTerms.filter(t => !coursesIn(cat, plan, t).some(c => cat.courses[c].coop)).map(t => <option key={t} value={t}>{termLabel(t)}</option>)}
            </select>
          )}
        </div>

        <button className="primary" onClick={run} disabled={running}>{running ? `Planning… ${elapsed}s` : results.length ? 'Plan again' : 'Plan my remaining terms'}</button>
        {error && <p className="err">{error}</p>}
      </section>

      {variants.length > 0 && (
        <div className="alts">
          {variants.map(v => {
            const r = results.find(x => x.variant.id === v.id);
            return <AltCard key={v.id} cat={cat} plan={plan} variant={v} result={r} onUse={apply} />;
          })}
        </div>
      )}
    </div>
  );
}

function AltCard({ cat, plan, variant, result, onUse }: { cat: Catalog; plan: PlanState; variant: Variant; result?: VariantResult; onUse: (r: VariantResult) => void }) {
  if (!result) return <article className="alt pending"><h3>{variant.label}</h3><p className="muted">Searching…</p></article>;
  if (result.status !== 'ok') {
    return (
      <article className="alt failed">
        <h3>{variant.label}</h3>
        <p className="err">{result.status === 'timeout' ? 'Ran out of time.' : 'No plan fits.'}</p>
        <p className="small muted">{result.note}</p>
      </article>
    );
  }
  const q = { ...plan, at: result.at, settings: { ...plan.settings, ...variant.settings } };
  const terms = [...new Set(Object.values(result.at).filter(t => t !== DONE && t >= defaultFirstTerm(cat)))].sort();
  const maxCH = Math.max(...terms.map(t => coursesIn(cat, q, t).reduce((s, c) => s + cat.course(c).ch, 0)));
  return (
    <article className="alt">
      <h3>{variant.label}</h3>
      <p className="alt-finish">Finish <b>{result.finish ? termLabel(result.finish) : '?'}</b></p>
      <p className="small">
        {result.proven ? <span className="ok">✓ Earliest possible{result.impossible.length ? ` (${result.impossible.map(termLabel).join(', ')} ruled out)` : ''}</span>
          : <span className="warnf">Best found in the time limit</span>}
      </p>
      <p className="small muted">{terms.length} terms · up to {maxCH} ch · searched {result.stats.nodes.toLocaleString()} states in {(result.stats.ms / 1000).toFixed(1)} s</p>
      <ol className="alt-terms">
        {terms.map(t => (
          <li key={t}><b>{termLabel(t)}</b> <span className="small">{coursesIn(cat, q, t).join(', ')}</span></li>
        ))}
      </ol>
      <button className="primary" onClick={() => onUse(result)}>Use this plan</button>
    </article>
  );
}
