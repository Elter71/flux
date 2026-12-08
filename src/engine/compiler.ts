/**
 * Diagram compiler: turns a free-form diagram into an executable program.
 *
 *  1. validates connections (unknown blocks/ports, more than one driver),
 *  2. finds feedback loops (Tarjan SCC) and classifies them:
 *       - a loop that contains at least one memory block (SR/RS/timer/counter/
 *         edge detector) is legal – the wire leaving the memory block is marked
 *         as a *feedback connection* and reads the previous-scan value,
 *       - a purely combinational loop is an error (highlighted in the editor),
 *  3. computes the evaluation order (topological sort) and a "layer" number
 *     for every block (longest path from the inputs) used by slow-motion
 *     animation.
 */
import { getPorts, isMemoryBlock } from './blocks';
import type { Block, CompileError, Connection, Diagram, SignalKey } from './types';
import { signalKey } from './types';

export interface CompiledProgram {
  /** Blocks by id. */
  blocks: Map<string, Block>;
  /** Valid connections (invalid ones are dropped and reported). */
  connections: Connection[];
  /** Evaluation order of block ids. */
  order: string[];
  /** For every block: input port id → signal key of the driving output. */
  inputWiring: Map<string, Map<string, SignalKey>>;
  /** Ids of connections closing a loop through a memory block (read previous scan value). */
  feedback: Set<string>;
  /** Layer (propagation depth) of every block; 0 = no driven inputs. */
  layers: Map<string, number>;
  maxLayer: number;
  errors: CompileError[];
  /** True when the program can run (no fatal errors). */
  ok: boolean;
}

/** Strongly connected components – Tarjan's algorithm (recursive; diagrams are small). */
function stronglyConnected(nodes: string[], succ: (n: string) => string[]): string[][] {
  let index = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const result: string[][] = [];

  const visit = (v: string): void => {
    idx.set(v, index);
    low.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);
    for (const w of succ(v)) {
      if (!idx.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, idx.get(w)!));
      }
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      result.push(comp);
    }
  };

  for (const n of nodes) if (!idx.has(n)) visit(n);
  return result;
}

/** Is this SCC an actual cycle (more than one node, or a self-loop)? */
const isCycle = (comp: string[], edges: Connection[]): boolean =>
  comp.length > 1 || edges.some((e) => e.source === comp[0] && e.target === comp[0]);

export function compile(diagram: Diagram): CompiledProgram {
  const errors: CompileError[] = [];
  const blocks = new Map(diagram.blocks.map((b) => [b.id, b]));

  // ---- 1. connection validation -------------------------------------------
  const connections: Connection[] = [];
  const driven = new Map<string, Connection>(); // `${target}:${port}` → connection
  for (const c of diagram.connections) {
    const src = blocks.get(c.source);
    const dst = blocks.get(c.target);
    const srcOk = src && getPorts(src).outputs.some((p) => p.id === c.sourcePort);
    const dstOk = dst && getPorts(dst).inputs.some((p) => p.id === c.targetPort);
    if (!srcOk || !dstOk) {
      // Typical after reducing the number of gate inputs – silently ignorable but reported.
      errors.push({ kind: 'dangling-connection', message: `Connection ${c.id} points to a port that does not exist.`, params: { connection: c.id }, blockIds: [], connectionIds: [c.id] });
      continue;
    }
    const key = signalKey(c.target, c.targetPort);
    const existing = driven.get(key);
    if (existing) {
      errors.push({ kind: 'multiple-drivers', message: `Input ${c.targetPort} of block ${c.target} has more than one source.`, params: { port: c.targetPort, block: c.target }, blockIds: [c.target], connectionIds: [existing.id, c.id] });
      continue;
    }
    driven.set(key, c);
    connections.push(c);
  }

  // ---- 2. loop analysis ----------------------------------------------------
  const ids = diagram.blocks.map((b) => b.id);
  const feedback = new Set<string>();
  const loopErrorEdges = new Set<string>();

  const successorsOf = (edges: Connection[]) => {
    const m = new Map<string, string[]>();
    for (const e of edges) (m.get(e.source) ?? m.set(e.source, []).get(e.source)!).push(e.target);
    return (n: string) => m.get(n) ?? [];
  };

  const reportLoop = (comp: string[], edges: Connection[]): void => {
    const set = new Set(comp);
    const loopEdges = edges.filter((e) => set.has(e.source) && set.has(e.target));
    loopEdges.forEach((e) => loopErrorEdges.add(e.id));
    errors.push({
      kind: 'combinational-loop',
      message:
        'Purely combinational loop (no memory block). Feedback is only allowed through SR/RS, a timer, a counter or an edge detector.',
      blockIds: comp,
      connectionIds: loopEdges.map((e) => e.id),
    });
  };

  for (const comp of stronglyConnected(ids, successorsOf(connections))) {
    if (!isCycle(comp, connections)) continue;
    const set = new Set(comp);
    const internal = connections.filter((e) => set.has(e.source) && set.has(e.target));
    // Break the loop at every wire leaving a memory block inside the SCC.
    const breakable = internal.filter((e) => isMemoryBlock(blocks.get(e.source)!.type));
    breakable.forEach((e) => feedback.add(e.id));
    const rest = internal.filter((e) => !feedback.has(e.id));
    // Whatever is still cyclic has no memory in it → combinational loop.
    for (const sub of stronglyConnected(comp, successorsOf(rest))) {
      if (isCycle(sub, rest)) reportLoop(sub, rest);
    }
  }

  // ---- 3. topological order + layers -----------------------------------------
  // Edges used for ordering: everything except feedback and erroneous loop edges.
  const orderEdges = connections.filter((e) => !feedback.has(e.id) && !loopErrorEdges.has(e.id));
  const indeg = new Map(ids.map((id) => [id, 0]));
  const out = new Map<string, Connection[]>();
  for (const e of orderEdges) {
    indeg.set(e.target, indeg.get(e.target)! + 1);
    (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e);
  }
  // Ready queue sorted left-to-right / top-to-bottom → stable, readable order (also for ST export).
  const pos = (id: string) => blocks.get(id)!.position;
  const byPosition = (a: string, b: string) => pos(a).x - pos(b).x || pos(a).y - pos(b).y || a.localeCompare(b);
  const ready = ids.filter((id) => indeg.get(id) === 0).sort(byPosition);
  const order: string[] = [];
  const layers = new Map<string, number>(ids.map((id) => [id, 0]));
  while (ready.length) {
    const n = ready.shift()!;
    order.push(n);
    for (const e of out.get(n) ?? []) {
      layers.set(e.target, Math.max(layers.get(e.target)!, layers.get(n)! + 1));
      indeg.set(e.target, indeg.get(e.target)! - 1);
      if (indeg.get(e.target) === 0) {
        ready.push(e.target);
        ready.sort(byPosition);
      }
    }
  }

  // ---- wiring table -----------------------------------------------------------
  const inputWiring = new Map<string, Map<string, SignalKey>>();
  for (const e of connections) {
    (inputWiring.get(e.target) ?? inputWiring.set(e.target, new Map()).get(e.target)!).set(e.targetPort, signalKey(e.source, e.sourcePort));
  }

  const maxLayer = Math.max(0, ...layers.values());
  const fatal = errors.some((e) => e.kind === 'combinational-loop');
  return { blocks, connections, order, inputWiring, feedback, layers, maxLayer, errors, ok: !fatal && order.length === ids.length };
}
