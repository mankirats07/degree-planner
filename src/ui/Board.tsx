// TERM BOARD — one column per term. Drag courses between terms (mouse), or use each card's
// "Move to" menu (phone). Every term re-validates live; problems are listed in plain words.
import { useEffect, useMemo, useState, type DragEvent } from 'react';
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
  update: (f: (p: PlanState) => PlanState, label?: string) => void;
  onSelect: (c: string) => void;
  /** An official model to show as badges on each card ("Model A: F27"). */
  overlay?: ModelCheck | null;
  onClearOverlay?: () => void;
}

const KINDS: Kind[] = ['core', 'math-sci', 'comp', 'te', 'coop'];
const POOL = '__pool';

/** Small stacked bar: total heaviness per kind. Full width = max courses × weight 5. */
function BalanceBar({ r, max }: { r: TermReport; max: number }) {
  return (
    <div className="balance" title={`Heaviness ${r.weight}: ` + KINDS.filter(k => r.mix[k]).map(k => `${KIND_LABEL[k]} ${r.mix[k]}`).join(', ')}>
      <div className="bal-bar">{KINDS.map(k => r.mix[k] ? <span key={k} className={`k-${k}`} style={{ width: `${(r.mix[k]! / max) * 100}%` }} /> : null)}</div>
      <span className="small muted">load {r.weight}</span>
    </div>
  );
}


/**
 * The whole degree as one load profile: a bar per term (height = heaviness, colour = course kinds),
 * grouped by school year, ending at the graduation term. Each year links to its row below.
 */
function DegreeProfile({ years, terms, reports, grad, max, yearOf }: {
  years: number[]; terms: string[]; reports: Record<string, TermReport>; grad: string | null; max: number; yearOf: (t: string) => number;
}) {
  // Until the plan is complete, show every term on the board so empty years read as gaps to fill.
  const last = grad ?? terms[terms.length - 1];
  if (!last) return null;
  const shown = terms.filter(t => t <= last);
  return (
    <nav className="degree-profile" aria-label="Load per term, to graduation">
      {years.filter(y => shown.some(t => yearOf(t) === y)).map(y => (
        <a key={y} href={`#y-${y}`} className="dp-year">
          <span className="dp-terms">
            {shown.filter(t => yearOf(t) === y).map(t => {
              const r = reports[t];
              return (
                <span key={t} className={`dp-term season-${seasonOf(t)} ${t === grad ? 'grad' : ''}`} title={`${termLabel(t)}: ${r.codes.length} courses, ${r.ch} ch, load ${r.weight}`}>
                  <span className="dp-bar">
                    {KINDS.map(k => r.mix[k] ? <i key={k} className={`k-${k}`} style={{ height: `${(r.mix[k]! / max) * 100}%` }} /> : null)}
                  </span>
                </span>
              );
            })}
          </span>
          <span className="dp-label">{y}–{String(y + 1).slice(2)}</span>
        </a>
      ))}
    </nav>
  );
}

/** A number field that lets you type freely and applies the value once it's a whole number in range;
 *  on leaving the field, anything else snaps back into range (or to the last good value if blank). */
function NumField({ value, min, max, onCommit, label }: { value: number; min: number; max: number; onCommit: (v: number) => void; label: string }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const ok = (t: string) => /^\d+$/.test(t) && +t >= min && +t <= max;
  return (
    <input type="number" inputMode="numeric" min={min} max={max} value={draft} aria-label={label} aria-invalid={!ok(draft) || undefined}
      onChange={e => { setDraft(e.target.value); if (ok(e.target.value) && +e.target.value !== value) onCommit(+e.target.value); }}
      onBlur={() => {
        const n = Math.round(Number(draft));
        const v = draft.trim() === '' || !Number.isFinite(n) ? value : Math.min(max, Math.max(min, n));
        setDraft(String(v));
        if (v !== value) onCommit(v);
      }} />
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

  const move = (code: string, to: string) => update(p => moveCourse(p, code, to === POOL ? null : to), to === POOL ? `Moved ${code} to Not planned` : `Moved ${code} to ${termLabel(to)}`);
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
        onDragEnd={() => setDragOver(null)}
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

  const toggleSummer = (s: string, on: boolean) =>
    update(p => ({ ...p, summers: on ? p.summers.filter(x => x !== s) : [...p.summers, s] }), on ? `Removed ${termLabel(s)}` : `Added ${termLabel(s)}`);
  /** Apply a limit (already clamped by NumField), keeping fewest ≤ most courses. */
  const setLimit = (key: 'minCourses' | 'maxCourses' | 'maxCH', v: number) => update(p => {
    const st = { ...p.settings, [key]: v };
    if (key === 'minCourses' && st.minCourses > st.maxCourses) st.maxCourses = st.minCourses;
    if (key === 'maxCourses' && st.maxCourses < st.minCourses) st.minCourses = st.maxCourses;
    return { ...p, settings: st };
  });
  const possibleSummers = summerTerms(cat, plan);
  const s = plan.settings;

  /** One term's column inside its school-year row. */
  const termCell = (t: string) => {
    const r = reports[t];
    const me = cat.me.terms[t];
    const errs = r.issues.filter(i => i.severity === 'error');
    const warns = r.issues.filter(i => i.severity === 'warning' && !i.course && i.kind !== 'forecast');
    const isSummer = seasonOf(t) === 'S';
    return (
      <section key={t} className={`col season-${seasonOf(t)} ${dragOver === t ? 'over' : ''} ${errs.length ? 'has-err' : ''} ${t === grad ? 'is-grad' : ''}`} {...dropProps(t)} aria-label={termLabel(t)}>
        <header className="col-head">
          <div className="col-title">
            <h3>{termLabel(t)}</h3>
            <span className="col-count"><b>{r.codes.length}</b> · {r.ch} ch</span>
          </div>
          <div className="tags">
            {t === grad && <span className="tag grad">Last term</span>}
            {me && <span className={`tag st-${me.status}`}>{me.status === 'in-progress' ? 'In progress' : 'Registered'}</span>}
            {r.isCoop && <span className="tag">Co-op</span>}
            {r.forecast && <span className="tag forecast" title={r.source}>Forecast times</span>}
            {!cat.scheduleFor(t) && <span className="tag">No timetable</span>}
            {isSummer && !r.codes.length && <button className="tag tag-btn" onClick={() => toggleSummer(t, true)} aria-label={`Remove ${termLabel(t)}`}>Remove</button>}
          </div>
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
        {r.codes.length > 0 && cat.scheduleFor(t) && (
          <button className="ghost small wk-toggle" onClick={() => setWeek(w => ({ ...w, [t]: !w[t] }))} aria-expanded={!!week[t]} aria-controls={`week-${t}`}>
            {week[t] ? 'Hide week' : 'Week view'}
          </button>
        )}
      </section>
    );
  };

  // Group terms into school years: Fall Y, Winter Y+1, Summer Y+1.
  const yearOf = (t: string) => +t.slice(0, 4) - (seasonOf(t) === 'F' ? 0 : 1);
  const firstYear = Math.min(...terms.map(yearOf));
  const lastYear = Math.max(...terms.map(yearOf));
  const gradYear = grad ? yearOf(grad) : null;
  const years: number[] = [];
  for (let y = firstYear; y <= lastYear; y++) {
    // After graduation, only show a year if something is placed in it.
    if (gradYear !== null && y > gradYear && !terms.some(t => yearOf(t) === y && reports[t].codes.length)) continue;
    years.push(y);
  }

  return (
    <div className="board-wrap">
      <div className="board-bar">
        <div className="board-summary">
          <h2 className="board-verdict">{grad ? `Finishes ${termLabel(grad)}` : `${pool.length} course${pool.length === 1 ? '' : 's'} not planned yet`}</h2>
          <span className={errorCount ? 'err' : 'ok'}>{errorCount ? `${errorCount} problem${errorCount === 1 ? '' : 's'}` : 'No problems'}</span>
          <span className="muted">{doneCount} done</span>
          {overlay && <span className="chip">Overlay: {overlay.label} <button className="x" onClick={onClearOverlay} aria-label="Hide model overlay">✕</button></span>}
        </div>
        <DegreeProfile years={years} terms={terms} reports={reports} grad={grad} max={balMax} yearOf={yearOf} />
        <details className="limits">
          <summary>Limits: {s.minCourses}–{s.maxCourses} courses · {s.maxCH} ch a term</summary>
          <div className="limits-body">
            <label>Courses per term <NumField value={s.minCourses} min={1} max={8} onCommit={v => setLimit('minCourses', v)} label="Fewest courses per term" />
              to <NumField value={s.maxCourses} min={1} max={8} onCommit={v => setLimit('maxCourses', v)} label="Most courses per term" /></label>
            <label>Most credit hours <NumField value={s.maxCH} min={3} max={30} onCommit={v => setLimit('maxCH', v)} label="Most credit hours per term" /></label>
          </div>
        </details>
      </div>

      <div className="board-grid">
        {/* Unplaced courses: a rail beside the years on wide screens, a short list on phones */}
        <section className={`col pool ${dragOver === POOL ? 'over' : ''} ${poolOpen ? 'open' : ''} ${pool.length ? '' : 'empty'}`} {...dropProps(POOL)} aria-label="Not planned">
          <header className="col-head">
            <div className="col-title"><h2>Not planned</h2><span className="col-count"><b>{pool.length}</b></span></div>
            <p className="small muted">{pool.length ? 'Highest priority first. Drag into a term, or use ⋯' : 'Everything is placed.'}</p>
          </header>
          <ul className="cards">{pool.map(c => card(c, null))}</ul>
          {pool.length > 3 && (
            <button className="ghost small wk-toggle pool-more" onClick={() => setPoolOpen(o => !o)} aria-expanded={poolOpen}>{poolOpen ? 'Show fewer' : `Show all ${pool.length}`}</button>
          )}
        </section>

        <div className="years">
          {years.map(y => {
            const fall = `${y}90`, winter = `${y + 1}10`, summer = `${y + 1}50`;
            const openWeeks = [fall, winter, summer].filter(t => week[t] && terms.includes(t));
            return (
              <section key={y} id={`y-${y}`} className="year" aria-label={`School year ${y}–${y + 1}`}>
                <header className="year-head">
                  <h2>{y}–{String(y + 1).slice(2)}</h2>
                  {(() => {
                    const ts = [fall, winter, summer].filter(t => terms.includes(t));
                    const n = ts.reduce((a, t) => a + reports[t].codes.length, 0);
                    const ch = ts.reduce((a, t) => a + reports[t].ch, 0);
                    return <span className="year-sum">{n} course{n === 1 ? '' : 's'} · {ch} ch</span>;
                  })()}
                </header>
                {[fall, winter].map(t => (terms.includes(t) ? termCell(t) : <div key={t} className="col-gap" aria-hidden />))}
                {terms.includes(summer)
                  ? termCell(summer)
                  : possibleSummers.includes(summer)
                    ? <button className="summer-add" onClick={() => toggleSummer(summer, false)}>+ Add {termLabel(summer)}</button>
                    : <div className="col-gap" aria-hidden />}
                {openWeeks.map(t => (
                  <div key={t} id={`week-${t}`} className="week-row">
                    <h3 className="week-title">Week · {termLabel(t)}</h3>
                    <WeekView cat={cat} plan={plan} report={reports[t]} update={update} onSelect={onSelect} />
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      </div>
      <p className="board-legend small muted">
        {KINDS.filter(k => k !== 'coop').map(k => <span key={k}><i className={`k-${k}`} />{KIND_LABEL[k]}</span>)}
        <span>● = heaviness (1–5)</span>
      </p>
    </div>
  );
}
