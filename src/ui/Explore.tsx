// EXPLORE tab: the occasional analysis views (official models, prerequisite graph, priority ranking)
// grouped under one tab so the phone's tab bar keeps only the everyday jobs.
import type { ReactNode } from 'react';

export type Lens = 'models' | 'graph' | 'priority';
const LENSES: { key: Lens; label: string; hint: string }[] = [
  { key: 'models', label: 'Official models', hint: 'Model A, B and the 4-year plan against the real timetable' },
  { key: 'graph', label: 'Prerequisites', hint: 'Every course and what it unlocks' },
  { key: 'priority', label: 'Priority', hint: 'Which courses matter most to take early' },
];

interface Props { lens: Lens; setLens: (l: Lens) => void; models: ReactNode; graph: ReactNode; priority: ReactNode }

export function Explore({ lens, setLens, models, graph, priority }: Props) {
  return (
    <div className={`explore lens-${lens}`}>
      <div className="lens-bar" role="tablist" aria-label="Explore views">
        {LENSES.map(l => (
          <button key={l.key} role="tab" aria-selected={lens === l.key} className={lens === l.key ? 'on' : ''} onClick={() => setLens(l.key)} title={l.hint}>
            {l.label}
          </button>
        ))}
      </div>
      <div className="lens-body" role="tabpanel">
        {lens === 'models' && models}
        {lens === 'graph' && graph}
        {lens === 'priority' && priority}
      </div>
    </div>
  );
}
