// ELECTIVES tab: pick technical electives and track the Mechatronics stream (rules in data/program.json).
import { useMemo } from 'react';
import { Catalog } from '../model/catalog';
import type { Req } from '../model/types';
import { seasonOf, termLabel } from '../model/terms';
import { activeCourses, DONE, statuses, type PlanState, type Status } from '../plan/state';
import { electiveSummary, toggleElective } from '../plan/electives';
import { DAY_NAME } from '../sched/meetings';
import { SEASON_WORD } from './status';

interface Props { cat: Catalog; plan: PlanState; update: (f: (p: PlanState) => PlanState, label?: string) => void; onSelect: (c: string) => void }

function Reqs({ r, st, onSelect }: { r: Req; st: Record<string, Status>; onSelect: (c: string) => void }) {
  if (typeof r === 'string') return <button className={`chip st-${st[r] ?? 'locked'}`} onClick={() => onSelect(r)}>{r}</button>;
  if (Array.isArray(r)) return <>{r.map((x, i) => <Reqs key={i} r={x} st={st} onSelect={onSelect} />)}</>;
  return <span className="anyof">one of {r.any.map((x, i) => <Reqs key={i} r={x} st={st} onSelect={onSelect} />)}</span>;
}

/** "Fall 2026: MWF 11:30, F 14:30" — lecture times from each schedule. */
function times(cat: Catalog, code: string): string[] {
  return cat.scheduleFiles.flatMap(f => {
    const secs = f.sections.filter(s => s.course === code && s.type === 'lecture');
    if (!secs.length) return [];
    const m = secs[0].meetings.map(x => `${[...x.days].map(d => DAY_NAME[d].slice(0, 2)).join('')} ${x.start}`).join(', ');
    return [`${SEASON_WORD[seasonOf(f.term)]}: ${m || 'online'}${secs.length > 1 ? ` (+${secs.length - 1} more)` : ''}`];
  });
}

export function Electives({ cat, plan, update, onSelect }: Props) {
  const T = cat.program.technicalElectives;
  const sum = useMemo(() => electiveSummary(cat, plan), [cat, plan]);
  const st = useMemo(() => statuses(cat, plan, [...new Set([...activeCourses(cat, plan), ...T.pool])]), [cat, plan, T.pool]);
  const streamCourses = new Set(Object.values(T.streams).flatMap(s => s.courses));
  const groups = [
    ...Object.entries(T.streams).map(([name, s]) => ({ title: `${name} stream`, courses: s.courses })),
    { title: 'Other technical electives', courses: T.pool.filter(c => !streamCourses.has(c)) },
  ];

  return (
    <div className="electives">
      <section className="te-summary">
        <div className="te-meter">
          <span className="te-label">Technical electives</span>
          <span className="pips" aria-label={`${sum.chosen.length} of ${sum.need}`}>
            {Array.from({ length: Math.max(sum.need, sum.chosen.length) }, (_, i) => <i key={i} className={i < sum.chosen.length ? 'on' : ''} />)}
          </span>
          <b>{sum.chosen.length} / {sum.need}</b>
        </div>
        {sum.streams.map(s => (
          <div key={s.name} className="te-meter">
            <span className="te-label">{s.name} stream</span>
            <span className="pips">{Array.from({ length: Math.max(s.min, s.chosen.length) }, (_, i) => <i key={i} className={i < s.chosen.length ? 'on stream' : ''} />)}</span>
            <b className={s.met ? 'ok' : 'err'}>{s.chosen.length} / {s.min} {s.met ? '✓' : ''}</b>
          </div>
        ))}
        {sum.problems.length > 0 && <ul className="issues">{sum.problems.map(p => <li key={p} className="err">{p}</li>)}</ul>}
        {sum.waivers.length > 0 && <p className="warn small">⚠ Needs department waiver: {sum.waivers.join(', ')}. They list MECH 3550, which is cancelled — ask the department early.</p>}
        <p className="small muted">Changing your picks doesn't move anything on the board. Run Auto-plan again to place new picks.</p>
      </section>

      {groups.map(g => (
        <section key={g.title} className="te-group">
          <h3>{g.title}</h3>
          <ul className="te-list">
            {g.courses.map(code => {
              const c = cat.course(code);
              const on = plan.te.includes(code);
              const notOffered = cat.notOfferedThisYear(code);
              const seasons = cat.seasons(code).filter(s => s !== 'S');
              const at = plan.at[code];
              return (
                <li key={code} className={`te-row ${on ? 'on' : ''}`}>
                  <label className="te-pick">
                    <input type="checkbox" checked={on} onChange={() => update(p => toggleElective(p, code))} aria-label={`Choose ${code}`} />
                  </label>
                  <div className="te-body">
                    <div className="te-top">
                      <button className="linkish" onClick={() => onSelect(code)}>{code}</button>
                      <span className="small muted">{c.ch} ch</span>
                      {at && <span className="tag">{at === DONE ? 'Done' : termLabel(at)}</span>}
                    </div>
                    <div className="small">{c.title}</div>
                    <div className="te-badges">
                      {c.waiver && <span className="tag waiver" title={c.waiver}>Needs department waiver</span>}
                      {notOffered
                        ? <span className="tag none">Not offered 2026-27</span>
                        : <span className={`tag ${seasons.length === 1 ? 'restricted' : ''}`}>{seasons.length === 2 ? 'Fall and Winter' : `${SEASON_WORD[seasons[0]]} only`}</span>}
                    </div>
                    <div className="te-reqs small"><span className="muted">Needs</span> {c.pre ? <Reqs r={Catalog.reqCodes(c.pre).length ? c.pre : []} st={st} onSelect={onSelect} /> : <span className="muted">nothing</span>}</div>
                    {!notOffered && <div className="small muted">{times(cat, code).join(' · ')}</div>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
