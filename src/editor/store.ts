/**
 * Diagram store (Zustand): React Flow nodes/edges are the source of truth for
 * the editor; `toDiagram()` converts them to the engine's JSON model.
 */
import type { Connection as FlowConnection, Edge, EdgeChangeset, Node, NodeChangeset } from '@xyflow/react';
import { create } from 'zustand';
import { createBlock, emptyDiagram, gateInputCount, isGate, newId, parseDiagram, serializeDiagram } from '../engine';
import type { Block, BlockParams, BlockType, Diagram } from '../engine';
import { startStopExample } from '../examples';
import { instantiateClip, makeClip, parseClip, PASTE_OFFSET, serializeClip } from './clipboard';
import { emptyHistory, record, redo, undo, type History } from './history';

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

/** What an undo step restores. */
interface Snapshot {
  name: string;
  nodes: PlcNode[];
  edges: SignalEdge[];
}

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
  /** Undo/redo stacks (see history.ts). */
  history: History<Snapshot>;
  undo: () => void;
  redo: () => void;
  /** Serialized clip of the selected blocks (null when nothing is selected). */
  copySelection: () => string | null;
  /** Copy, then delete the selection. */
  cutSelection: () => string | null;
  /** Paste a serialized clip; returns false when the text is not a Flux clip. */
  paste: (text: string) => boolean;
  /** Copy + paste in one step (Ctrl+D). */
  duplicate: () => void;
}

const initial = loadInitial();

/** Restored elements come back unselected, so undo never leaves a stale selection. */
const restore = (snap: Snapshot): Snapshot => ({
  name: snap.name,
  nodes: snap.nodes.map((n) => ({ ...n, selected: false })),
  edges: snap.edges.map((e) => ({ ...e, selected: false })),
});

export const useDiagramStore = create<DiagramStore>((set, get) => {
  /** True between the first and last position change of a mouse drag. */
  let dragging = false;
  /** Repeated pastes of the same clip cascade down-right instead of stacking. */
  let lastClip = '';
  let pasteCount = 0;

  /**
   * Save the current state as an undo step. Call *before* mutating.
   * Actions sharing a `key` in quick succession become one step.
   */
  const commit = (key?: string) => {
    const { name, nodes, edges, history } = get();
    set({ history: record(history, { name, nodes, edges }, key) });
  };

  return {
    name: initial.name,
    loadId: 0,
    ...fromDiagram(initial),
    history: emptyHistory<Snapshot>(),

    onNodesChange: (changes) => {
      const list = changes.toArray();
      if (list.some((c) => c.type === 'remove')) commit('delete');
      const moves = list.filter((c) => c.type === 'position');
      if (moves.some((c) => c.dragging)) {
        // One undo step per drag: snapshot only when the drag starts.
        if (!dragging) commit();
        dragging = true;
      } else if (moves.some((c) => c.dragging === false)) {
        dragging = false;
      } else if (moves.length) {
        commit('nudge'); // keyboard arrows – consecutive nudges coalesce
      }
      set({ nodes: changes.applyTo(get().nodes) });
    },
    onEdgesChange: (changes) => {
      if (changes.toArray().some((c) => c.type === 'remove')) commit('delete');
      set({ edges: changes.applyTo(get().edges) });
    },

    onConnect: (c) => {
      if (!c.sourceHandle || !c.targetHandle) return;
      commit();
      // An input can have only one driver: a new wire replaces the old one.
      const edges = get().edges.filter((e) => !(e.target === c.target && e.targetHandle === c.targetHandle));
      edges.push({ id: newId('w'), type: 'signal', source: c.source, sourceHandle: c.sourceHandle, target: c.target, targetHandle: c.targetHandle });
      set({ edges });
    },

    addBlock: (type, position) => {
      commit();
      const existing = get().diagram().blocks;
      // Don't drop a new block on top of an existing one: move it down a row until free.
      const taken = (p: { x: number; y: number }) => existing.some((b) => Math.abs(b.position.x - p.x) < 120 && Math.abs(b.position.y - p.y) < 70);
      while (taken(position)) position = { x: position.x, y: position.y + 80 };
      const block = createBlock(type, position, existing);
      const node = { ...blockToNode(block), selected: true };
      set({ nodes: [...get().nodes.map((n) => ({ ...n, selected: false })), node] });
      return block.id;
    },

    updateParams: (id, patch) => {
      // Typing into the same field is one undo step, not one per keystroke.
      commit(`param:${id}:${Object.keys(patch).join(',')}`);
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

    removeBlock: (id) => {
      commit();
      set({ nodes: get().nodes.filter((n) => n.id !== id), edges: get().edges.filter((e) => e.source !== id && e.target !== id) });
    },

    select: (ids) => {
      const s = new Set(ids);
      set({ nodes: get().nodes.map((n) => ({ ...n, selected: s.has(n.id) })) });
    },

    setName: (name) => {
      commit('name');
      set({ name });
    },
    loadDiagram: (d) => {
      commit();
      set({ name: d.name, loadId: get().loadId + 1, ...fromDiagram(d) });
    },
    clear: () => {
      commit();
      set({ name: emptyDiagram().name, loadId: get().loadId + 1, nodes: [], edges: [] });
    },
    diagram: () => toDiagram(get().name, get().nodes, get().edges),

    undo: () => {
      const { name, nodes, edges } = get();
      const res = undo(get().history, { name, nodes, edges });
      if (res) set({ ...restore(res.state), history: res.history });
    },
    redo: () => {
      const { name, nodes, edges } = get();
      const res = redo(get().history, { name, nodes, edges });
      if (res) set({ ...restore(res.state), history: res.history });
    },

    copySelection: () => {
      const d = get().diagram();
      const selected = new Set(get().nodes.filter((n) => n.selected).map((n) => n.id));
      const clip = makeClip(d.blocks, d.connections, selected);
      if (!clip) return null;
      lastClip = serializeClip(clip);
      pasteCount = 0;
      return lastClip;
    },
    cutSelection: () => {
      const text = get().copySelection();
      if (!text) return null;
      commit();
      const gone = new Set(get().nodes.filter((n) => n.selected).map((n) => n.id));
      set({
        nodes: get().nodes.filter((n) => !gone.has(n.id)),
        edges: get().edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)),
      });
      // Pasting after a cut puts the blocks back in place.
      pasteCount = -1;
      return text;
    },
    paste: (text) => {
      const clip = parseClip(text);
      if (!clip) return false;
      if (text !== lastClip) {
        lastClip = text;
        pasteCount = 0;
      }
      pasteCount++;
      commit();
      const { blocks, connections } = instantiateClip(clip, get().diagram().blocks, pasteCount * PASTE_OFFSET);
      const pasted = fromDiagram({ version: 1, name: '', blocks, connections });
      set({
        // The pasted blocks become the selection, ready to be dragged into place.
        nodes: [...get().nodes.map((n) => ({ ...n, selected: false })), ...pasted.nodes.map((n) => ({ ...n, selected: true }))],
        edges: [...get().edges.map((e) => ({ ...e, selected: false })), ...pasted.edges],
      });
      return true;
    },
    duplicate: () => {
      const text = get().copySelection();
      if (text) get().paste(text);
    },
  };
});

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
