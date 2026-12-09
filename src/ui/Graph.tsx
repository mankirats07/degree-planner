// PREREQUISITE GRAPH — every course as a node, laid out left-to-right in layers by elkjs.
// Solid arrows = prerequisite (earlier term). Dashed arrows = co-requisite (earlier or same term).
// Tapping a course highlights what it needs (upstream) and what it unlocks (downstream).
import { useEffect, useMemo, useState } from 'react';
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, type Edge as RFEdge, type Node as RFNode, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import ELK from 'elkjs/lib/elk.bundled.js';
import type { Catalog } from '../model/catalog';
import { adjacency, courseEdges, reachable } from '../plan/graph';
import { activeCourses, statuses, STATUS_LABEL, type PlanState, type Status } from '../plan/state';
import { STATUS_ORDER } from './status';

const W = 132, H = 48;
const elk = new ELK();

type CourseNodeData = { code: string; title: string; ch: number; status: Status; dim: boolean; role: 'self' | 'up' | 'down' | null; extra: boolean };

function CourseNode({ data }: NodeProps<RFNode<CourseNodeData>>) {
  return (
    <div className={`gnode st-${data.status} ${data.dim ? 'dim' : ''} ${data.role ? 'role-' + data.role : ''} ${data.extra ? 'extra' : ''}`} title={`${data.code}: ${data.title}`}>
      <Handle type="target" position={Position.Left} className="ghandle" />
      <div className="gcode">{data.code}</div>
      <div className="gmeta">{data.ch} ch · {STATUS_LABEL[data.status]}</div>
      <Handle type="source" position={Position.Right} className="ghandle" />
    </div>
  );
}
const nodeTypes = { course: CourseNode };

export function Graph({ cat, plan, selected, onSelect }: { cat: Catalog; plan: PlanState; selected: string | null; onSelect: (c: string | null) => void }) {
  const [showAllTe, setShowAllTe] = useState(false);
  // On phones, start with finished courses hidden so the rest is big enough to tap.
  const [hideDone, setHideDone] = useState(() => typeof window !== 'undefined' && window.innerWidth < 720);

  // Which courses to draw: required + chosen electives (+ the other electives, faded, if asked).
  const active = useMemo(() => activeCourses(cat, plan).filter(c => !cat.course(c).coop), [cat, plan]);
  const extras = useMemo(() => showAllTe ? cat.program.technicalElectives.pool.filter(c => !plan.te.includes(c)) : [], [cat, plan.te, showAllTe]);
  const st = useMemo(() => statuses(cat, plan, [...active, ...extras]), [cat, plan, active, extras]);
  const codes = useMemo(() => [...active, ...extras].filter(c => !(hideDone && st[c] === 'done')), [active, extras, hideDone, st]);
  const edges = useMemo(() => courseEdges(cat, codes), [cat, codes]);
  const adj = useMemo(() => adjacency(edges), [edges]);

  // Layout (async). Only re-run when the set of courses changes, not on every selection.
  const [pos, setPos] = useState<Record<string, { x: number; y: number }> | null>(null);
  const layoutKey = codes.join('|');
  useEffect(() => {
    let live = true;
    elk.layout({
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': 'RIGHT',
        'elk.layered.spacing.nodeNodeBetweenLayers': '70',
        'elk.spacing.nodeNode': '16',
        'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
        // Courses with no prerequisites all start in the left-most column.
        'elk.layered.layering.strategy': 'LONGEST_PATH_SOURCE',
      },
      children: codes.map(id => ({ id, width: W, height: H })),
      edges: edges.map((e, i) => ({ id: 'e' + i, sources: [e.from], targets: [e.to] })),
    }).then(g => {
      if (!live) return;
      setPos(Object.fromEntries((g.children ?? []).map(n => [n.id, { x: n.x ?? 0, y: n.y ?? 0 }])));
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);

  // Highlight sets for the selected course.
  const up = useMemo(() => selected && codes.includes(selected) ? reachable(adj, selected, 'up') : null, [adj, selected, codes]);
  const down = useMemo(() => selected && codes.includes(selected) ? reachable(adj, selected, 'down') : null, [adj, selected, codes]);
  const roleOf = (c: string): CourseNodeData['role'] => !selected || !up ? null : c === selected ? 'self' : up.has(c) ? 'up' : down!.has(c) ? 'down' : null;

  const rfNodes: RFNode<CourseNodeData>[] = useMemo(() => !pos ? [] : codes.map(code => {
    const role = roleOf(code);
    return {
      id: code, type: 'course', position: pos[code] ?? { x: 0, y: 0 }, draggable: false,
      data: { code, title: cat.course(code).title, ch: cat.course(code).ch, status: st[code], role, dim: !!up && !role, extra: extras.includes(code) },
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [pos, codes, st, up, down, selected, extras, cat]);

  const rfEdges: RFEdge[] = useMemo(() => edges.map((e, i) => {
    const onPath = !!up && ((up.has(e.from) || e.from === selected) && (up.has(e.to) || e.to === selected) ||
      (down!.has(e.to) || e.to === selected) && (down!.has(e.from) || e.from === selected));
    const cls = !up ? '' : onPath ? (up.has(e.to) || e.to === selected ? 'edge-up' : 'edge-down') : 'edge-dim';
    return {
      id: 'e' + i, source: e.from, target: e.to, className: `gedge ${e.type} ${cls}`,
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
      style: e.type === 'co' ? { strokeDasharray: '6 4' } : undefined,
      zIndex: onPath ? 1 : 0,
    };
  }), [edges, up, down, selected]);

  return (
    <div className="graph-wrap">
      <div className="graph-toolbar">
        <div className="legend" aria-label="Status colours">
          {STATUS_ORDER.map(s => <span key={s} className={`legend-item st-${s}`}><i />{STATUS_LABEL[s]}</span>)}
          <span className="legend-item"><svg width="26" height="8"><line x1="0" y1="4" x2="26" y2="4" className="lg-pre" /></svg>prerequisite</span>
          <span className="legend-item"><svg width="26" height="8"><line x1="0" y1="4" x2="26" y2="4" className="lg-co" /></svg>co-requisite</span>
        </div>
        <div className="toggles">
          <label><input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide done</label>
          <label><input type="checkbox" checked={showAllTe} onChange={e => setShowAllTe(e.target.checked)} /> All electives</label>
        </div>
      </div>
      <div className="graph-canvas">
        {pos && (
          <ReactFlow
            key={layoutKey}
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={nodeTypes}
            onNodeClick={(_, n) => onSelect(n.id === selected ? null : n.id)}
            onPaneClick={() => onSelect(null)}
            nodesConnectable={false}
            nodesDraggable={false}
            elementsSelectable={false}
            fitView
            fitViewOptions={{ padding: 0.08 }}
            minZoom={0.15}
            maxZoom={2}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={24} size={1} />
            <Controls showInteractive={false} />
          </ReactFlow>
        )}
        {!pos && <div className="loading">Laying out the graph…</div>}
      </div>
    </div>
  );
}
