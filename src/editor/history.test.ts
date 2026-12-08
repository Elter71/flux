import { NodeChangeset, EdgeChangeset } from '@xyflow/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { startStopExample } from '../examples';
import { COALESCE_MS, emptyHistory, HISTORY_LIMIT, record, redo, undo } from './history';
import { useDiagramStore, type PlcNode, type SignalEdge } from './store';

describe('history (pure)', () => {
  it('undoes and redoes in order', () => {
    let h = emptyHistory<number>();
    h = record(h, 1, undefined, 0);
    h = record(h, 2, undefined, 1000);
    const u1 = undo(h, 3)!;
    expect(u1.state).toBe(2);
    const u2 = undo(u1.history, u1.state)!;
    expect(u2.state).toBe(1);
    expect(undo(u2.history, u2.state)).toBeNull();
    const r1 = redo(u2.history, u2.state)!;
    expect(r1.state).toBe(2);
    expect(redo(r1.history, r1.state)!.state).toBe(3);
  });

  it(`keeps at most ${HISTORY_LIMIT} steps`, () => {
    let h = emptyHistory<number>();
    for (let i = 0; i < 10; i++) h = record(h, i, undefined, i * 1000);
    expect(h.past).toEqual([5, 6, 7, 8, 9]);
  });

  it('coalesces actions with the same key in quick succession', () => {
    let h = emptyHistory<string>();
    h = record(h, 'a', 'name', 0);
    h = record(h, 'ab', 'name', 100);
    h = record(h, 'abc', 'name', 200);
    expect(h.past).toEqual(['a']);
    h = record(h, 'abcd', 'name', 200 + COALESCE_MS + 1);
    expect(h.past).toEqual(['a', 'abcd']);
  });

  it('a new action clears the redo stack', () => {
    let h = record(emptyHistory<number>(), 1, undefined, 0);
    h = undo(h, 2)!.history;
    expect(h.future).toEqual([2]);
    h = record(h, 1, undefined, 5000);
    expect(h.future).toEqual([]);
  });
});

describe('diagram store undo/redo', () => {
  const store = useDiagramStore;
  const ids = () => store.getState().nodes.map((n) => n.id).sort();

  beforeEach(() => {
    store.getState().loadDiagram(startStopExample());
    store.setState({ history: emptyHistory() });
  });

  it('undoes adding a block and redoes it', () => {
    const before = ids();
    const id = store.getState().addBlock('AND', { x: 0, y: 0 });
    expect(ids()).toContain(id);
    store.getState().undo();
    expect(ids()).toEqual(before);
    store.getState().redo();
    expect(ids()).toContain(id);
  });

  it('treats one Delete press (nodes + their edges) as a single step', () => {
    const edgesBefore = store.getState().edges.length;
    store.getState().onNodesChange(new NodeChangeset<PlcNode>([{ id: 'rs', type: 'remove' }]));
    store.getState().onEdgesChange(new EdgeChangeset<SignalEdge>(store.getState().edges.filter((e) => e.source === 'rs' || e.target === 'rs').map((e) => ({ id: e.id, type: 'remove' as const }))));
    expect(ids()).not.toContain('rs');
    store.getState().undo();
    expect(ids()).toContain('rs');
    expect(store.getState().edges).toHaveLength(edgesBefore);
  });

  it('records one step per drag, not per mouse move', () => {
    const start = store.getState().nodes.find((n) => n.id === 'not')!.position;
    for (let x = 1; x <= 5; x++) store.getState().onNodesChange(new NodeChangeset<PlcNode>([{ id: 'not', type: 'position', position: { x: start.x + x * 10, y: start.y }, dragging: true }]));
    store.getState().onNodesChange(new NodeChangeset<PlcNode>([{ id: 'not', type: 'position', dragging: false }]));
    expect(store.getState().history.past).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().nodes.find((n) => n.id === 'not')!.position).toEqual(start);
  });

  it('ignores selection changes', () => {
    store.getState().onNodesChange(new NodeChangeset<PlcNode>([{ id: 'not', type: 'select', selected: true }]));
    expect(store.getState().history.past).toHaveLength(0);
  });

  it('typing a tag name is a single undo step', () => {
    for (const tag of ['M', 'Mo', 'Mot', 'Motor']) store.getState().updateParams('motor', { tag });
    expect(store.getState().history.past).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().nodes.find((n) => n.id === 'motor')!.data.params.tag).toBe('Conveyor_Motor');
  });

  it(`can go back at most ${HISTORY_LIMIT} steps`, () => {
    for (let i = 0; i < 8; i++) store.getState().addBlock('NOT', { x: i * 10, y: 0 });
    let steps = 0;
    while (store.getState().history.past.length) {
      store.getState().undo();
      steps++;
    }
    expect(steps).toBe(HISTORY_LIMIT);
    expect(store.getState().nodes).toHaveLength(startStopExample().blocks.length + 8 - HISTORY_LIMIT);
  });
});
