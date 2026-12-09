// WEEK VIEW for one term: Mon–Fri, 8:00–21:00, showing the chosen lecture/lab/tutorial sections.
// Pick a section per type to pin it (for courses you're registered in); "Auto" lets the solver choose.
import type { Catalog } from '../model/catalog';
import type { SectionType } from '../model/types';
import { DAY_NAME, fmtTime, toSlots } from '../sched/meetings';
import { isTimed } from '../sched/sections';
import { setPins, type PlanState } from '../plan/state';
import type { TermReport } from '../plan/termCheck';

const START = 8 * 60, END = 21 * 60, PX_PER_MIN = 0.7;
const DAYS = ['M', 'T', 'W', 'R', 'F'];
const TYPE_LETTER: Record<SectionType, string> = { lecture: 'L', lab: 'Lab', tutorial: 'Tut' };

/** A stable, distinct colour per course within a term. */
export const courseHue = (i: number) => (i * 67 + 210) % 360;

interface Props {
  cat: Catalog;
  plan: PlanState;
  report: TermReport;
  update: (f: (p: PlanState) => PlanState, label?: string) => void;
  onSelect: (c: string) => void;
}

export function WeekView({ cat, plan, report, update, onSelect }: Props) {
  const { term, choice } = report;
  const ref = cat.scheduleFor(term);
  const study = report.codes.filter(c => !cat.course(c).coop);
  const timed = study.filter(c => isTimed(cat, c, term));
  const untimed = study.filter(c => !isTimed(cat, c, term));
  const unfit = timed.filter(c => !choice[c]);
  const hue = (c: string) => courseHue(study.indexOf(c));
  const pins = plan.pins[term] ?? {};

  const blocks = Object.values(choice).flatMap(o => o.sections.flatMap(s =>
    toSlots(s.meetings).filter(sl => DAYS.includes(sl.day)).map(sl => ({ code: o.course, sec: s, sl }))));
  const online = Object.values(choice).flatMap(o => o.sections.filter(s => !s.meetings.length).map(s => `${o.course} ${s.section}`));

  const hours = Array.from({ length: (END - START) / 60 + 1 }, (_, i) => START + i * 60);

  return (
    <div className="week">
      {!ref && <p className="muted small">No schedule for this term, so there's nothing to draw. Summer times aren't in the data.</p>}
      {ref && (
        <div className="wk-grid" style={{ height: (END - START) * PX_PER_MIN + 24 }}>
          <div className="wk-times">
            {hours.map(h => <span key={h} style={{ top: (h - START) * PX_PER_MIN + 24 }}>{fmtTime(h)}</span>)}
          </div>
          {DAYS.map(d => (
            <div key={d} className="wk-day">
              <div className="wk-dayname">{DAY_NAME[d]}</div>
              {hours.map(h => <div key={h} className="wk-line" style={{ top: (h - START) * PX_PER_MIN + 24 }} />)}
              {blocks.filter(b => b.sl.day === d).map((b, i) => (
                <button
                  key={i}
                  className={`wk-block ${b.sl.alternating ? 'alt' : ''}`}
                  style={{ top: (Math.max(b.sl.start, START) - START) * PX_PER_MIN + 24, height: Math.max(16, (Math.min(b.sl.end, END) - Math.max(b.sl.start, START)) * PX_PER_MIN - 2), ['--h' as string]: hue(b.code) }}
                  title={`${b.code} ${b.sec.section} (${b.sec.type}) ${fmtTime(b.sl.start)}–${fmtTime(b.sl.end)}${b.sl.alternating ? ', alternating weeks' : ''}${b.sec.instructor ? ' · ' + b.sec.instructor : ''}`}
                  onClick={() => onSelect(b.code)}
                >
                  <b>{b.code.replace(' ', ' ')}</b>
                  <span>{TYPE_LETTER[b.sec.type]} {b.sec.section}{b.sl.alternating ? ' · alt wk' : ''}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {ref && timed.length > 0 && (
        <div className="pin-list">
          <h4>Sections {ref.forecast && <span className="tag forecast">forecast</span>}</h4>
          {timed.map(code => {
            const secs = ref.file.sections.filter(s => s.course === code);
            const types = (['lecture', 'lab', 'tutorial'] as SectionType[]).filter(t => secs.some(s => s.type === t));
            const pinned = pins[code] ?? [];
            const chosen = choice[code]?.sections ?? [];
            const setType = (type: SectionType, name: string) => {
              const keep = pinned.filter(n => secs.find(s => s.section === n)?.type !== type);
              update(p => setPins(p, term, code, name ? [...keep, name] : keep));
            };
            return (
              <div key={code} className="pin-row" style={{ ['--h' as string]: hue(code) }}>
                <span className="pin-code"><i />{code}{pinned.length > 0 && <span title="Pinned"> 📌</span>}</span>
                {types.map(t => {
                  const cur = pinned.find(n => secs.find(s => s.section === n)?.type === t) ?? '';
                  const auto = chosen.find(s => s.type === t)?.section;
                  return (
                    <label key={t} className="small">{TYPE_LETTER[t]}{' '}
                      <select value={cur} onChange={e => setType(t, e.target.value)} aria-label={`${code} ${t} section`}>
                        <option value="">Auto{auto && !cur ? ` (${auto})` : ''}</option>
                        {secs.filter(s => s.type === t).map(s => (
                          <option key={s.section} value={s.section}>{s.section} {s.meetings.map(m => `${m.days} ${m.start}`).join(', ') || 'online'}</option>
                        ))}
                      </select>
                    </label>
                  );
                })}
                {chosen.length > 0 && pinned.length === 0 && (
                  <button className="ghost tiny" onClick={() => update(p => setPins(p, term, code, chosen.map(s => s.section)))}>Pin these</button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {unfit.length > 0 && <p className="small err">Couldn't fit: {unfit.join(', ')}.</p>}
      {online.length > 0 && <p className="small muted">Online / no set time: {online.join(', ')}.</p>}
      {untimed.length > 0 && <p className="small muted">Not time-checked: {untimed.map(c => cat.course(c).slot ? `${c} (you pick the course)` : c).join(', ')}.</p>}
    </div>
  );
}
