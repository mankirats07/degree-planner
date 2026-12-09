// Detail panel for one course: requirements, seasons, sections, planned term, and heaviness overrides.
import { useMemo } from 'react';
import { Catalog } from '../model/catalog';
import type { Kind, Req } from '../model/types';
import { termLabel } from '../model/terms';
import { adjacency, courseEdges, reachable } from '../plan/graph';
import { activeCourses, DONE, kindOf, statuses, STATUS_LABEL, weightOf, type PlanState, type Status } from '../plan/state';
import { rankCourses } from '../plan/priority';
import { DAY_NAME } from '../sched/meetings';
import { KIND_LABEL, SEASON_WORD } from './status';

interface Props {
  cat: Catalog;
  plan: PlanState;
  code: string;
  onSelect: (c: string) => void;
  onClose: () => void;
  update: (f: (p: PlanState) => PlanState, label?: string) => void;
}

/** A requirement as clickable course chips, coloured by status. */
function ReqView({ r, st, onSelect }: { r: Req; st: Record<string, Status>; onSelect: (c: string) => void }) {
  if (typeof r === 'string') return <button className={`chip st-${st[r] ?? 'locked'}`} onClick={() => onSelect(r)}>{r}</button>;
  if (Array.isArray(r)) return <>{r.map((x, i) => <ReqView key={i} r={x} st={st} onSelect={onSelect} />)}</>;
  return <span className="anyof">one of {r.any.map((x, i) => <span key={i}>{i > 0 && ' or '}<ReqView r={x} st={st} onSelect={onSelect} /></span>)}</span>;
}

const days = (d: string) => [...d].map(x => DAY_NAME[x]).join('/');

export function CourseDetail({ cat, plan, code, onSelect, onClose, update }: Props) {
  const c = cat.course(code);
  const all = useMemo(() => [...new Set([...activeCourses(cat, plan), ...cat.program.technicalElectives.pool])], [cat, plan]);
  const st = useMemo(() => statuses(cat, plan, all), [cat, plan, all]);
  const adj = useMemo(() => adjacency(courseEdges(cat, all)), [cat, all]);
  const unlocks = [...reachable(adj, code, 'down')].filter(x => activeCourses(cat, plan).includes(x));
  const rank = useMemo(() => rankCourses(cat, plan).find(r => r.code === code), [cat, plan, code]);
  const at = plan.at[code];
  const seasons = cat.seasons(code);
  const isTe = c.kind === 'te';

  return (
    <aside className="detail" aria-label={`${code} details`}>
      <div className="detail-head">
        <div>
          <h2>{code}</h2>
          <p className="detail-title">{c.title}</p>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
      </div>

      <div className="pills">
        <span className={`pill st-${st[code]}`}>{STATUS_LABEL[st[code]]}</span>
        <span className="pill">{c.ch} credit hours</span>
        {c.stream && <span className="pill stream">{c.stream} stream</span>}
        {isTe && <span className="pill">{plan.te.includes(code) ? 'Chosen elective' : 'Not chosen'}</span>}
      </div>

      {c.waiver && <p className="warn">⚠ Needs department waiver: {c.waiver}</p>}
      {isTe && cat.notOfferedThisYear(code) && <p className="warn">Not offered this year: no sections in the current schedule.</p>}
      {c.notes && !c.waiver && <p className="note">{c.notes}</p>}

      <dl className="facts">
        <dt>Planned for</dt>
        <dd>{at === DONE ? 'Done' : at ? termLabel(at) : 'Not planned yet'}</dd>
        <dt>Prerequisites</dt>
        <dd>{c.pre ? <ReqView r={c.pre} st={st} onSelect={onSelect} /> : <span className="muted">None</span>}</dd>
        {c.co && <><dt>Co-requisites</dt><dd><ReqView r={c.co} st={st} onSelect={onSelect} /><div className="small muted">Earlier or in the same term.</div></dd></>}
        {c.minCH && <><dt>Credit hours first</dt><dd>{c.minCH} earned before the term</dd></>}
        {c.equivalents && <><dt>Also counts</dt><dd>{c.equivalents.join(', ')}</dd></>}
        <dt>Runs in</dt>
        <dd>{seasons.length ? seasons.map(s => SEASON_WORD[s]).join(', ') : 'Unknown'}{c.noTimetable && <span className="small muted"> (you pick the section; not time-checked)</span>}</dd>
        <dt>Unlocks</dt>
        <dd>{unlocks.length ? unlocks.map(u => <button key={u} className={`chip st-${st[u]}`} onClick={() => onSelect(u)}>{u}</button>) : <span className="muted">Nothing else in the plan</span>}</dd>
      </dl>

      {rank && (
        <section>
          <h3>Priority {rank.score}</h3>
          <ul className="small breakdown-list">
            <li>Critical path {rank.criticalPath} term{rank.criticalPath > 1 ? 's' : ''}: +{rank.breakdown.criticalPath}</li>
            <li>Unlocks {rank.downstream} course{rank.downstream === 1 ? '' : 's'} in total: +{rank.breakdown.downstream}</li>
            <li>{rank.direct} direct unlock{rank.direct === 1 ? '' : 's'}: +{rank.breakdown.direct}</li>
            <li>{rank.offering}: +{rank.breakdown.oneSeason}</li>
            <li>Section options {rank.scarcity ?? 'n/a'}: +{rank.breakdown.scarcity}</li>
          </ul>
        </section>
      )}

      <section>
        <h3>Heaviness</h3>
        <div className="override">
          <label>Weight{' '}
            <select value={weightOf(cat, plan, code)} onChange={e => { const v = +e.target.value; update(p => ({ ...p, weights: { ...p.weights, [code]: v } })); }}>
              {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}{n === c.weight ? ' (default)' : ''}</option>)}
            </select>
          </label>
          <label>Kind{' '}
            <select value={kindOf(cat, plan, code)} onChange={e => { const v = e.target.value as Kind; update(p => ({ ...p, kinds: { ...p.kinds, [code]: v } })); }}>
              {(Object.keys(KIND_LABEL) as Kind[]).filter(k => k !== 'coop').map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </label>
        </div>
      </section>

      <section>
        <h3>Sections</h3>
        {cat.scheduleFiles.map(f => {
          const secs = f.sections.filter(s => s.course === code);
          return (
            <div key={f.term} className="sec-block">
              <h4>{f.label}</h4>
              {secs.length ? (
                <table className="sec-table">
                  <tbody>
                    {secs.map(s => (
                      <tr key={s.section}>
                        <td><b>{s.section}</b><div className="small muted">{s.type}</div></td>
                        <td>{s.meetings.length ? s.meetings.map((m, i) => <div key={i}>{days(m.days)} {m.start}–{m.end}{m.alternating && <span className="chip alt" title="Meets every second week">alt. weeks</span>}</div>) : <span className="muted">Online / no set time</span>}</td>
                        <td className="small">{s.instructor ?? ''}<div className="muted">CRN {s.crn}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="muted small">Not offered.</p>}
            </div>
          );
        })}
      </section>
    </aside>
  );
}
