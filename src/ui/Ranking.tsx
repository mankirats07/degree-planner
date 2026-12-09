// PRIORITY RANKING view: one row per remaining course, sortable by any column.
// The scoring rules live in src/plan/priority.ts.
import { useMemo, useState } from 'react';
import type { Catalog } from '../model/catalog';
import { POINTS, rankCourses, type Rank } from '../plan/priority';
import type { PlanState } from '../plan/state';

type Col = 'score' | 'code' | 'criticalPath' | 'downstream' | 'direct' | 'offering' | 'scarcity';

const COLS: { key: Col; label: string; short: string; help: string }[] = [
  { key: 'code', label: 'Course', short: 'Course', help: 'Course code' },
  { key: 'score', label: 'Priority', short: 'Score', help: 'Total priority score (breakdown bar shows where it comes from)' },
  { key: 'criticalPath', label: 'Critical path', short: 'Path', help: 'Terms in the longest chain still ahead of this course, counting itself' },
  { key: 'downstream', label: 'Total unlocks', short: 'Down', help: 'Every remaining course that depends on it, directly or not' },
  { key: 'direct', label: 'Direct unlocks', short: 'Direct', help: 'Remaining courses that list it as a prerequisite or co-requisite' },
  { key: 'offering', label: 'Runs', short: 'Runs', help: 'Seasons it is offered in this year’s schedule' },
  { key: 'scarcity', label: 'Section options', short: 'Options', help: 'Clash-free lecture/lab/tutorial combinations (fewest of its seasons)' },
];

const PARTS = [
  { key: 'criticalPath', label: `Critical path (${POINTS.criticalPath}/term)` },
  { key: 'downstream', label: `Total unlocks (${POINTS.downstream} each)` },
  { key: 'direct', label: `Direct unlocks (${POINTS.direct} each)` },
  { key: 'oneSeason', label: `One season only (+${POINTS.oneSeason})` },
  { key: 'scarcity', label: 'Few sections (+1 to +3)' },
] as const;

function sortValue(r: Rank, k: Col): number | string {
  if (k === 'code') return r.code;
  if (k === 'offering') return r.offering;
  if (k === 'scarcity') return r.scarcity ?? 999;
  return r[k];
}

function Breakdown({ r, max }: { r: Rank; max: number }) {
  return (
    <div className="bdbar" title={PARTS.map(p => `${p.label}: ${r.breakdown[p.key]}`).join('\n')} aria-hidden>
      {PARTS.map(p => r.breakdown[p.key] > 0 && <span key={p.key} className={`bd-${p.key}`} style={{ width: `${(r.breakdown[p.key] / max) * 100}%` }} />)}
    </div>
  );
}

const optionsText = (r: Rank) => Object.entries(r.options).map(([s, n]) => `${s} ${n ?? '–'}`).join(' · ') || '–';

export function Ranking({ cat, plan, onSelect }: { cat: Catalog; plan: PlanState; onSelect: (c: string) => void }) {
  const ranks = useMemo(() => rankCourses(cat, plan), [cat, plan]);
  const [sort, setSort] = useState<{ key: Col; desc: boolean }>({ key: 'score', desc: true });
  const sorted = useMemo(() => {
    const out = [...ranks].sort((a, b) => {
      const x = sortValue(a, sort.key), y = sortValue(b, sort.key);
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return sort.desc ? -c : c;
    });
    return out;
  }, [ranks, sort]);
  const max = Math.max(1, ...ranks.map(r => r.score));
  const clickHeader = (key: Col) => setSort(s => s.key === key ? { key, desc: !s.desc } : { key, desc: key !== 'code' && key !== 'scarcity' && key !== 'offering' });

  return (
    <div className="ranking">
      <div className="rank-head">
        <p className="muted">{ranks.length} courses still to plan. Higher score = take it sooner.</p>
        <div className="bd-legend">{PARTS.map(p => <span key={p.key}><i className={`bd-${p.key}`} />{p.label}</span>)}</div>
        <label className="sort-select">Sort by{' '}
          <select value={`${sort.key}:${sort.desc ? 'd' : 'a'}`} onChange={e => { const [k, d] = e.target.value.split(':'); setSort({ key: k as Col, desc: d === 'd' }); }}>
            {COLS.flatMap(c => [<option key={c.key + 'd'} value={`${c.key}:d`}>{c.label} (high → low)</option>, <option key={c.key + 'a'} value={`${c.key}:a`}>{c.label} (low → high)</option>])}
          </select>
        </label>
      </div>

      {/* Wide screens: a sortable table */}
      <table className="rank-table">
        <thead>
          <tr>
            <th className="num">#</th>
            {COLS.map(c => (
              <th key={c.key} title={c.help} aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
                <button onClick={() => clickHeader(c.key)}>{c.label}{sort.key === c.key ? (sort.desc ? ' ▼' : ' ▲') : ''}</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={r.code} onClick={() => onSelect(r.code)}>
              <td className="num muted">{i + 1}</td>
              <td><button className="linkish" onClick={() => onSelect(r.code)}>{r.code}</button><div className="muted small clip">{cat.course(r.code).title}</div></td>
              <td className="score"><b>{r.score}</b><Breakdown r={r} max={max} /></td>
              <td className="num">{r.criticalPath}</td>
              <td className="num">{r.downstream}</td>
              <td className="num">{r.direct}</td>
              <td><span className={`offer ${r.offering.includes('only') ? 'restricted' : ''} ${r.offering.startsWith('Not') ? 'none' : ''}`}>{r.offering}</span>{r.summer && <span className="chip">Summer OK</span>}</td>
              <td className="num">{optionsText(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Phones: cards */}
      <ol className="rank-cards">
        {sorted.map((r, i) => (
          <li key={r.code}>
            <button className="rank-card" onClick={() => onSelect(r.code)}>
              <div className="rc-top">
                <span className="muted">{i + 1}</span>
                <b>{r.code}</b>
                <span className="rc-score">{r.score}</span>
              </div>
              <div className="muted small clip">{cat.course(r.code).title}</div>
              <Breakdown r={r} max={max} />
              <div className="rc-stats small">
                <span>Path <b>{r.criticalPath}</b></span>
                <span>Unlocks <b>{r.downstream}</b> ({r.direct} direct)</span>
                <span className={`offer ${r.offering.includes('only') ? 'restricted' : ''}`}>{r.offering}</span>
                <span>Options {optionsText(r)}</span>
              </div>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
