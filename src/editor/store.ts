/**
 * Diagram store (Zustand): React Flow nodes/edges are the source of truth for
 * the editor; `toDiagram()` converts them to the engine's JSON model.
 */
import type { Connection as FlowConnection, Edge, EdgeChangeset, Node, NodeChangeset } from '@xyflow/react';
import { create } from 'zustand';
import { createBlock, emptyDiagram, gateInputCount, isGate, newId, parseDiagram, serializeDiagram } from '../engine';
import type { Block, BlockParams, BlockType, Diagram } from '../engine';
import { startStopExample } from '../examples';

export interface BlockData extends Record<string, unknown> {
  blockType: BlockType;
  params: BlockParams;
}
export type PlcNode = Node<BlockData, 'plc'>;
export type SignalEdge = Edge<Record<string, never>, 'signal'>;

const STORAGE_KEY = 'flux-plc:diagram';

// ---- conversions ---------------------------------------------------------------

const blockToNode = (b: Block): PlcNode => ({
  id: b.id,
  type: 'plc',
  position: b.position,
  data: { blockType: b.type, params: b.params },
});

export function toDiagram(name: string, nodes: PlcNode[], edges: SignalEdge[]): Diagram {
  return {
    version: 1,
    name,
    blocks: nodes.map((n) => ({ id: n.id, type: n.data.blockType, params: n.data.params, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) } })),
    connections: edges.map((e) => ({ id: e.id, source: e.source, sourcePort: e.sourceHandle ?? 'Q', target: e.target, targetPort: e.targetHandle ?? 'IN' })),
  };
}

function fromDiagram(d: Diagram): { nodes: PlcNode[]; edges: SignalEdge[] } {
  return {
    nodes: d.blocks.map(blockToNode),
    edges: d.connections.map((c) => ({ id: c.id, type: 'signal', source: c.source, sourceHandle: c.sourcePort, target: c.target, targetHandle: c.targetPort })),
  };
}

function loadInitial(): Diagram {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return parseDiagram(JSON.parse(raw));
  } catch (e) {
    console.warn('Could not load the saved diagram, loading an example instead.', e);
  }
  return startStopExample();
}

// ---- store -----------------------------------------------------------------------

interface DiagramStore {
  name: string;
  /** Incremented whenever a whole diagram is loaded – the canvas re-fits the view. */
  loadId: number;
  nodes: PlcNode[];
  edges: SignalEdge[];
  onNodesChange: (changes: NodeChangeset<PlcNode>) => void;
  onEdgesChange: (changes: EdgeChangeset<SignalEdge>) => void;
  onConnect: (c: FlowConnection) => void;
  addBlock: (type: BlockType, position: { x: number; y: number }) => string;
  updateParams: (id: string, patch: Partial<BlockParams>) => void;
  removeBlock: (id: string) => void;
  select: (ids: string[]) => void;
  setName: (name: string) => void;
  loadDiagram: (d: Diagram) => void;
  clear: () => void;
  diagram: () => Diagram;
}

const initial = loadInitial();

export const useDiagramStore = create<DiagramStore>((set, get) => ({
  name: initial.name,
  loadId: 0,
  ...fromDiagram(initial),

  onNodesChange: (changes) => set({ nodes: changes.applyTo(get().nodes) }),
  onEdgesChange: (changes) => set({ edges: changes.applyTo(get().edges) }),

  onConnect: (c) => {
    if (!c.sourceHandle || !c.targetHandle) return;
    // An input can have only one driver: a new wire replaces the old one.
    const edges = get().edges.filter((e) => !(e.target === c.target && e.targetHandle === c.targetHandle));
    edges.push({ id: newId('w'), type: 'signal', source: c.source, sourceHandle: c.sourceHandle, target: c.target, targetHandle: c.targetHandle });
    set({ edges });
  },

  addBlock: (type, position) => {
    const existing = get().diagram().blocks;
    const block = createBlock(type, position, existing);
    const node = { ...blockToNode(block), selected: true };
    set({ nodes: [...get().nodes.map((n) => ({ ...n, selected: false })), node] });
    return block.id;
  },

  updateParams: (id, patch) => {
    let nodes = get().nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, params: { ...n.data.params, ...patch } } } : n));
    let edges = get().edges;
    // Fewer gate inputs → drop wires connected to removed ports.
    const node = nodes.find((n) => n.id === id);
    if (node && isGate(node.data.blockType) && patch.inputs !== undefined) {
      const count = gateInputCount(node.data.params);
      nodes = nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, params: { ...n.data.params, inputs: count } } } : n));
      edges = edges.filter((e) => e.target !== id || Number(e.targetHandle?.slice(2)) <= count);
    }
    set({ nodes, edges });
  },

  removeBlock: (id) => set({ nodes: get().nodes.filter((n) => n.id !== id), edges: get().edges.filter((e) => e.source !== id && e.target !== id) }),

  select: (ids) => {
    const s = new Set(ids);
    set({ nodes: get().nodes.map((n) => ({ ...n, selected: s.has(n.id) })) });
  },

  setName: (name) => set({ name }),
  loadDiagram: (d) => set({ name: d.name, loadId: get().loadId + 1, ...fromDiagram(d) }),
  clear: () => set({ name: emptyDiagram().name, loadId: get().loadId + 1, nodes: [], edges: [] }),
  diagram: () => toDiagram(get().name, get().nodes, get().edges),
}));

// ---- persistence: debounced autosave to localStorage -------------------------------
let saveTimer: ReturnType<typeof setTimeout> | undefined;
useDiagramStore.subscribe((s, prev) => {
  if (s.nodes === prev.nodes && s.edges === prev.edges && s.name === prev.name) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, serializeDiagram(useDiagramStore.getState().diagram()));
    } catch (e) {
      console.warn('Autosave failed', e);
    }
  }, 400);
});

/**
 * Structural signature of the diagram: everything that affects the logic,
 * but not positions or selection. Used to recompile only when needed.
 */
export function structureKey(nodes: PlcNode[], edges: SignalEdge[]): string {
  return JSON.stringify([
    nodes.map((n) => [n.id, n.data.blockType, n.data.params]),
    edges.map((e) => [e.id, e.source, e.sourceHandle, e.target, e.targetHandle]),
  ]);
}
