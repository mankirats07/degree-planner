// TERM BOARD — one column per term. Drag courses between terms (mouse), or use each card's
// "Move to" menu (phone). Every term re-validates live; problems are listed in plain words.
import { useMemo, useState, type DragEvent } from 'react';
import type { Catalog } from '../model/catalog';
import type { Kind } from '../model/types';
import { seasonOf, termLabel } from '../model/terms';
import { activeCourses, DONE, kindOf, moveCourse, weightOf, type PlanState } from '../plan/state';
import { boardTerms, graduationTerm, summerTerms, termReport, type TermReport } from '../plan/termCheck';
import { rankCourses } from '../plan/priority';
import { WeekView } from './WeekView';
import type { ModelCheck } from '../plan/models';
import { termShort } from '../model/terms';
import { KIND_LABEL } from './status';

interface Props {
  cat: Catalog;
  plan: PlanState;
  update: (f: (p: PlanState) => PlanState) => void;
  onSelect: (c: string) => void;
  /** An official model to show as badges on each card ("Model A: F27"). */
  overlay?: ModelCheck | null;
  onClearOverlay?: () => void;
}

const KINDS: Kind[] = ['core', 'math-sci', 'comp', 'te', 'coop'];
const POOL = '__pool';
/** How many unplaced courses to show before "Show all". */
const POOL_PREVIEW = 8;

/** Small stacked bar: total heaviness per kind. Full width = max courses × weight 5. */
function BalanceBar({ r, max }: { r: TermReport; max: number }) {
  return (
    <div className="balance" title={`Heaviness ${r.weight}: ` + KINDS.filter(k => r.mix[k]).map(k => `${KIND_LABEL[k]} ${r.mix[k]}`).join(', ')}>
      <div className="bal-bar">{KINDS.map(k => r.mix[k] ? <span key={k} className={`k-${k}`} style={{ width: `${(r.mix[k]! / max) * 100}%` }} /> : null)}</div>
      <span className="small muted">load {r.weight}</span>
    </div>
  );
}

export function Board({ cat, plan, update, onSelect, overlay, onClearOverlay }: Props) {
  const terms = useMemo(() => boardTerms(cat, plan), [cat, plan]);
  const reports = useMemo(() => Object.fromEntries(terms.map(t => [t, termReport(cat, plan, t)])), [cat, plan, terms]);
  const rank = useMemo(() => Object.fromEntries(rankCourses(cat, plan).map(r => [r.code, r.score])), [cat, plan]);
  const pool = useMemo(() => activeCourses(cat, plan).filter(c => !plan.at[c]).sort((a, b) => (rank[b] ?? 0) - (rank[a] ?? 0)), [cat, plan, rank]);
  const doneCount = activeCourses(cat, plan).filter(c => plan.at[c] === DONE).length;
  const grad = graduationTerm(cat, plan);
  const errorCount = Object.values(reports).reduce((n, r) => n + r.issues.filter(i => i.severity === 'error').length, 0);
  const [week, setWeek] = useState<Record<string, boolean>>({});
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [poolOpen, setPoolOpen] = useState(false);
  const balMax = plan.settings.maxCourses * 5;

  const move = (code: string, to: string) => update(p => moveCourse(p, code, to === POOL ? null : to));
  const onDrop = (to: string) => (e: DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const code = e.dataTransfer.getData('text/course');
    if (code) move(code, to);
  };
  const dropProps = (to: string) => ({
    onDragOver: (e: DragEvent) => { e.preventDefault(); setDragOver(to); },
    onDragLeave: () => setDragOver(d => (d === to ? null : d)),
    onDrop: onDrop(to),
  });

  const card = (code: string, term: string | null, r?: TermReport) => {
    const c = cat.course(code);
    const errs = r?.issues.filter(i => i.course === code && i.severity === 'error') ?? [];
    const warns = r?.issues.filter(i => i.course === code && i.severity === 'warning') ?? [];
    const pinned = term ? !!plan.pins[term]?.[code] : false;
    const w = weightOf(cat, plan, code);
    return (
      <li
        key={code}
        className={`card k-${kindOf(cat, plan, code)} ${errs.length ? 'bad' : ''}`}
        draggable
        onDragStart={e => { e.dataTransfer.setData('text/course', code); e.dataTransfer.effectAllowed = 'move'; }}
      >
        <button className="card-main" onClick={() => onSelect(code)} title={c.title}>
          <span className="card-code">{code}{pinned && <span title="Sections pinned"> 📌</span>}</span>
          <span className="card-meta">
            {c.ch} ch · <span className="dots" aria-label={`weight ${w} of 5`}>{'●'.repeat(w)}<span className="off">{'●'.repeat(5 - w)}</span></span>
            {errs.length > 0 && <span className="flag err" title={errs.map(i => i.text).join('\n')}> ⚠</span>}
            {!errs.length && warns.length > 0 && <span className="flag warnf" title={warns.map(i => i.text).join('\n')}> !</span>}
          </span>
          {overlay?.at[code] && overlay.at[code] !== DONE && (
            <span className={`ovl ${!term ? '' : term > overlay.at[code] ? 'later' : term < overlay.at[code] ? 'earlier' : 'same'}`} title={`${overlay.label} puts ${code} in ${termLabel(overlay.at[code])}`}>
              {overlay.key === 'Y4' ? '4-yr' : `Model ${overlay.key}`}: {termShort(overlay.at[code])}
            </span>
          )}
        </button>
        <select className="move" value="" aria-label={`Move ${code} to`} onChange={e => e.target.value && move(code, e.target.value)}>
          <option value="">⋯</option>
          <option disabled>Move {code} to…</option>
          {terms.filter(t => t !== term).map(t => <option key={t} value={t}>{termLabel(t)}</option>)}
          {term && <option value={POOL}>Not planned</option>}
        </select>
      </li>
    );
  };

  return (
    <div className="board-wrap">
      <div className="board-bar">
        <div className="board-summary">
          <b>{grad ? `Finishes ${termLabel(grad)}` : `${pool.length} course${pool.length === 1 ? '' : 's'} not planned yet`}</b>
          <span className={errorCount ? 'err' : 'ok'}>{errorCount ? `${errorCount} problem${errorCount === 1 ? '' : 's'}` : 'No problems'}</span>
          <span className="muted">{doneCount} done</span>
          {overlay && <span className="chip">Overlay: {overlay.label} <button className="x" onClick={onClearOverlay} aria-label="Hide model overlay">✕</button></span>}
        </div>
        <div className="board-settings">
          <label>Courses/term <input type="number" min={1} max={8} value={plan.settings.minCourses} onChange={e => update(p => ({ ...p, settings: { ...p.settings, minCourses: +e.target.value } }))} />
            –<input type="number" min={1} max={8} value={plan.settings.maxCourses} onChange={e => update(p => ({ ...p, settings: { ...p.settings, maxCourses: +e.target.value } }))} /></label>
          <label>Max credit hours <input type="number" min={3} max={30} value={plan.settings.maxCH} onChange={e => update(p => ({ ...p, settings: { ...p.settings, maxCH: +e.target.value } }))} /></label>
          <span className="summers">
            {summerTerms(cat, plan).map(s => {
              const on = plan.summers.includes(s);
              return <button key={s} className={`toggle ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => update(p => ({ ...p, summers: on ? p.summers.filter(x => x !== s) : [...p.summers, s] }))}>{on ? '✓ ' : '+ '}{termLabel(s)}</button>;
            })}
          </span>
        </div>
      </div>

      <div className="board">
        {/* Unplaced courses */}
        <section className={`col pool ${dragOver === POOL ? 'over' : ''}`} {...dropProps(POOL)}>
          <header className="col-head"><h3>Not planned <span className="muted">({pool.length})</span></h3><p className="small muted">Highest priority first. Drag into a term, or use ⋯</p></header>
          <ul className="cards">{(poolOpen ? pool : pool.slice(0, POOL_PREVIEW)).map(c => card(c, null))}</ul>
          {pool.length > POOL_PREVIEW && (
            <button className="ghost small wk-toggle" onClick={() => setPoolOpen(o => !o)}>{poolOpen ? 'Show fewer' : `Show all ${pool.length}`}</button>
          )}
          {!pool.length && <p className="small muted">Everything is placed.</p>}
        </section>

        {terms.map(t => {
          const r = reports[t];
          const me = cat.me.terms[t];
          const errs = r.issues.filter(i => i.severity === 'error');
          const warns = r.issues.filter(i => i.severity === 'warning' && !i.course && i.kind !== 'forecast');
          return (
            <section key={t} className={`col season-${seasonOf(t)} ${dragOver === t ? 'over' : ''} ${errs.length ? 'has-err' : ''}`} {...dropProps(t)}>
              <header className="col-head">
                <h3>{termLabel(t)}</h3>
                <div className="tags">
                  {me && <span className={`tag st-${me.status}`}>{me.status === 'in-progress' ? 'In progress' : 'Registered'}</span>}
                  {r.isCoop && <span className="tag">Co-op</span>}
                  {r.forecast && <span className="tag forecast" title={r.source}>Forecast times</span>}
                  {!cat.scheduleFor(t) && <span className="tag">No timetable</span>}
                </div>
                <p className="small"><b>{r.codes.length}</b> course{r.codes.length === 1 ? '' : 's'} · <b>{r.ch}</b> ch</p>
                {r.codes.length > 0 && <BalanceBar r={r} max={balMax} />}
              </header>
              <ul className="cards">{r.codes.map(c => card(c, t, r))}</ul>
              {!r.codes.length && <p className="small muted drop-hint">Drop courses here</p>}
              {(errs.length > 0 || warns.length > 0) && (
                <ul className="issues">
                  {errs.map((i, k) => <li key={k} className="err">{i.text}</li>)}
                  {warns.map((i, k) => <li key={'w' + k} className="warnf">{i.text}</li>)}
                </ul>
              )}
              {r.codes.length > 0 && (
                <button className="ghost small wk-toggle" onClick={() => setWeek(w => ({ ...w, [t]: !w[t] }))} aria-expanded={!!week[t]}>
                  {week[t] ? 'Hide week' : 'Week view'}
                </button>
              )}
              {week[t] && <WeekView cat={cat} plan={plan} report={r} update={update} onSelect={onSelect} />}
            </section>
          );
        })}
      </div>
      <p className="board-legend small muted">
        {KINDS.filter(k => k !== 'coop').map(k => <span key={k}><i className={`k-${k}`} />{KIND_LABEL[k]}</span>)}
        <span>● = heaviness (1–5)</span>
      </p>
    </div>
  );
}
