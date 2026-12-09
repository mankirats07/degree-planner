// COMPARE tab: the department's model programs laid over the real terms, showing where each breaks
// against the real 2026-27 timetable, and how your plan compares course by course.
import { useMemo, useState } from 'react';
import type { Catalog } from '../model/catalog';
import { termLabel, termShort } from '../model/terms';
import { DONE, type PlanState } from '../plan/state';
import { checkModel, modelKeys } from '../plan/models';

interface Props {
  cat: Catalog;
  plan: PlanState;
  overlay: string | null;
  setOverlay: (k: string | null) => void;
  onSelect: (c: string) => void;
}

/** How your placement of a course compares with the model's. */
export function versus(yours: string | undefined, model: string | undefined): { text: string; cls: string } {
  if (!model) return { text: '', cls: '' };
  if (yours === DONE) return { text: 'done', cls: 'same' };
  if (!yours) return { text: 'not planned', cls: 'later' };
  if (yours === model) return { text: 'same term', cls: 'same' };
  return yours > model ? { text: `you: ${termShort(yours)} (later)`, cls: 'later' } : { text: `you: ${termShort(yours)} (earlier)`, cls: 'earlier' };
}

export function Compare({ cat, plan, overlay, setOverlay, onSelect }: Props) {
  const keys = useMemo(() => modelKeys(cat), [cat]);
  const checks = useMemo(() => Object.fromEntries(keys.map(k => [k.key, checkModel(cat, plan, k.key)])), [cat, plan, keys]);
  const [sel, setSel] = useState(overlay ?? keys[0]?.key);
  const m = checks[sel];
  if (!m) return null;

  return (
    <div className="compare">
      <div className="model-pick" role="tablist">
        {keys.map(k => (
          <button key={k.key} role="tab" aria-selected={sel === k.key} className={sel === k.key ? 'on' : ''} onClick={() => setSel(k.key)}>
            {k.label}
            <span className={`count ${checks[k.key].breakCount ? 'err' : 'ok'}`}>{checks[k.key].breakCount ? `${checks[k.key].breakCount} break${checks[k.key].breakCount === 1 ? '' : 's'}` : 'fits'}</span>
          </button>
        ))}
      </div>
      <div className="model-bar">
        <p className="small muted">
          Laid over the real terms from {termLabel(cat.program.models.startsAt)}, as if first year were done, and checked against the real
          2026-27 timetable (later years reuse it). "TE" slots use your chosen electives where one fits.
          {m.assumedDone.length > 0 && <> Not listed in this model (taken in its first year): {m.assumedDone.join(', ')}.</>}
        </p>
        <label className="check"><input type="checkbox" checked={overlay === sel} onChange={e => setOverlay(e.target.checked ? sel : null)} /> Show this model on the Terms board</label>
      </div>

      <div className="model-terms">
        {m.terms.map(t => {
          const errs = t.breaks.filter(b => b.severity === 'error');
          const slots = m.teFill.filter(f => f.term === t.term);
          return (
            <article key={t.term} className={`mterm ${errs.length ? 'has-err' : 'fine'}`}>
              <header>
                <h3>{termLabel(t.term)}</h3>
                <span className={`small ${errs.length ? 'err' : 'ok'}`}>{errs.length ? `${errs.length} break${errs.length === 1 ? '' : 's'}` : '✓ fits'}</span>
              </header>
              <ul className="mcourses">
                {t.codes.map(c => {
                  const v = versus(plan.at[c], t.term);
                  const isTe = slots.some(s => s.course === c);
                  return (
                    <li key={c}>
                      <button className="linkish" onClick={() => onSelect(c)}>{c}</button>
                      {isTe && <span className="tag">TE slot</span>}
                      <span className={`vs ${v.cls}`}>{v.text}</span>
                    </li>
                  );
                })}
                {slots.filter(s => !s.course).map((_, i) => <li key={'e' + i} className="muted">TE slot — nothing fits</li>)}
              </ul>
              {t.breaks.length > 0 && <ul className="issues">{t.breaks.map((b, i) => <li key={i} className={b.severity === 'error' ? 'err' : 'warnf'}>{b.text}</li>)}</ul>}
            </article>
          );
        })}
      </div>
    </div>
  );
}
