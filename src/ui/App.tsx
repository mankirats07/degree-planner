// App shell: tabs (bottom bar on phones, top on wide screens) and the course detail panel.
import { lazy, Suspense, useMemo, useState } from 'react';
import { catalog } from '../model/load';
import { usePlan } from './usePlan';
import { Ranking } from './Ranking';
import { CourseDetail } from './CourseDetail';
import { Board } from './Board';
import { Planner } from './Planner';
import { Electives } from './Electives';
import { Compare } from './Compare';
import { checkModel } from '../plan/models';
import { SyncMenu } from './SyncMenu';
import { useSync } from '../sync/useSync';
import { UpdateBanner } from './UpdateBanner';
import { UndoBar } from './UndoBar';
import { Explore, type Lens } from './Explore';

// The graph's layout engine is big (~1.5 MB), so it loads only when the Graph tab is first opened.
const Graph = lazy(() => import('./Graph').then(m => ({ default: m.Graph })));

// Four everyday tabs; the occasional analysis views live inside Explore.
type Tab = 'board' | 'planner' | 'electives' | 'explore';
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'board', label: 'Terms', icon: '▦' },
  { key: 'planner', label: 'Auto-plan', icon: '✦' },
  { key: 'electives', label: 'Electives', icon: '★' },
  { key: 'explore', label: 'Explore', icon: '◉' },
];

export function App() {
  const cat = catalog;
  const { plan, update, replace, reset, undo, canUndo, lastAction, dismissAction } = usePlan(cat);
  const sync = useSync(cat, plan, replace);
  const [tab, setTab] = useState<Tab>('board');
  const [lens, setLens] = useState<Lens>('models');
  const [selected, setSelected] = useState<string | null>(null);
  /** Official model shown as badges on the Terms board (null = none). */
  const [overlay, setOverlay] = useState<string | null>(null);
  const overlayCheck = useMemo(() => (overlay ? checkModel(cat, plan, overlay) : null), [cat, plan, overlay]);

  return (
    <div className={`app ${selected ? 'has-detail' : ''}`}>
      <header className="topbar">
        <h1>Degree Planner <span className="muted">Mech · Mechatronics</span></h1>
        <nav className="tabs" aria-label="Views">
          {TABS.map(t => (
            <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)} aria-current={tab === t.key ? 'page' : undefined}>
              <span className="tab-icon" aria-hidden>{t.icon}</span>{t.label}
            </button>
          ))}
        </nav>
        <SyncMenu cat={cat} plan={plan} update={update} reset={() => { reset(); setSelected(null); }} sync={sync} />
      </header>
      <main className="main">
        <div className="view">
          {tab === 'board' && <Board cat={cat} plan={plan} update={update} onSelect={setSelected} overlay={overlayCheck} onClearOverlay={() => setOverlay(null)} />}
          {tab === 'planner' && <Planner cat={cat} plan={plan} update={update} onApplied={() => setTab('board')} />}
          {tab === 'electives' && <Electives cat={cat} plan={plan} update={update} onSelect={setSelected} />}
          {tab === 'explore' && (
            <Explore
              lens={lens}
              setLens={setLens}
              models={<Compare cat={cat} plan={plan} overlay={overlay} setOverlay={setOverlay} onSelect={setSelected} />}
              graph={<Suspense fallback={<p className="muted pad">Loading the graph…</p>}><Graph cat={cat} plan={plan} selected={selected} onSelect={setSelected} /></Suspense>}
              priority={<Ranking cat={cat} plan={plan} onSelect={setSelected} />}
            />
          )}
        </div>
        {selected && <CourseDetail cat={cat} plan={plan} code={selected} onSelect={setSelected} onClose={() => setSelected(null)} update={update} />}
      </main>
      <UndoBar action={lastAction} canUndo={canUndo} undo={undo} dismiss={dismissAction} />
      <UpdateBanner />
    </div>
  );
}
