// Prerequisite graph helpers: edges between courses, and what a course needs / unlocks.
import { Catalog } from '../model/catalog';

/** from -> to means "from is needed for to". 'pre' = earlier term; 'co' = earlier or same term. */
export interface Edge { from: string; to: string; type: 'pre' | 'co' }

/** All prerequisite and co-requisite edges between the given courses. */
export function courseEdges(cat: Catalog, codes: string[]): Edge[] {
  const set = new Set(codes);
  const out: Edge[] = [];
  for (const to of codes) {
    const c = cat.course(to);
    for (const from of new Set(Catalog.reqCodes(c.pre))) if (set.has(from)) out.push({ from, to, type: 'pre' });
    for (const from of new Set(Catalog.reqCodes(c.co))) if (set.has(from)) out.push({ from, to, type: 'co' });
  }
  return out;
}

export interface Adjacency { out: Map<string, Edge[]>; in: Map<string, Edge[]> }

export function adjacency(edges: Edge[]): Adjacency {
  const out = new Map<string, Edge[]>(), inn = new Map<string, Edge[]>();
  for (const e of edges) {
    (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(e);
    (inn.get(e.to) ?? inn.set(e.to, []).get(e.to)!).push(e);
  }
  return { out, in: inn };
}

/** Every course reachable following edges forward (downstream = unlocks) or backward (upstream = needs). */
export function reachable(adj: Adjacency, start: string, dir: 'up' | 'down'): Set<string> {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length) {
    const x = stack.pop()!;
    const next = dir === 'down' ? (adj.out.get(x) ?? []).map(e => e.to) : (adj.in.get(x) ?? []).map(e => e.from);
    for (const y of next) if (!seen.has(y)) { seen.add(y); stack.push(y); }
  }
  return seen;
}
