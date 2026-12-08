/**
 * The React Flow canvas. Everything interactive (drag, zoom, pan, connect,
 * minimap, selection, delete) comes from React Flow – this component only
 * wires it to our stores and handles drops from the palette.
 */
import { Background, BackgroundVariant, Controls, MiniMap, Panel, ReactFlow, useNodesInitialized, useReactFlow, type EdgeTypes, type NodeTypes } from '@xyflow/react';
import { useCallback, useEffect, useRef, type DragEvent } from 'react';
import { BLOCK_META, type BlockGroup, type BlockType } from '../engine';
import { useT } from '../i18n';
import { useSimStore } from '../sim/store';
import { DND_MIME } from './Palette';
import { PlcNode } from './PlcNode';
import { SignalEdge } from './SignalEdge';
import { useDiagramStore, type PlcNode as PlcNodeType, type SignalEdge as SignalEdgeType } from './store';

const nodeTypes: NodeTypes = { plc: PlcNode };
const edgeTypes: EdgeTypes = { signal: SignalEdge };

const MINIMAP_COLORS: Record<BlockGroup, string> = {
  io: '#0ea5e9',
  logic: '#94a3b8',
  memory: '#a78bfa',
  edges: '#f472b6',
  timers: '#fbbf24',
  counters: '#fb923c',
};

export function Canvas() {
  const t = useT();
  const nodes = useDiagramStore((s) => s.nodes);
  const edges = useDiagramStore((s) => s.edges);
  const onNodesChange = useDiagramStore((s) => s.onNodesChange);
  const onEdgesChange = useDiagramStore((s) => s.onEdgesChange);
  const onConnect = useDiagramStore((s) => s.onConnect);
  const addBlock = useDiagramStore((s) => s.addBlock);
  const loopErrors = useSimStore((s) => s.program.errors.filter((e) => e.kind === 'combinational-loop').length);
  const revealLayer = useSimStore((s) => s.revealLayer);
  const maxLayer = useSimStore((s) => s.program.maxLayer);
  const { screenToFlowPosition, fitView } = useReactFlow();

  // Fit the view once node sizes are measured, and again after loading a diagram.
  const loadId = useDiagramStore((s) => s.loadId);
  const initialized = useNodesInitialized();
  const fittedFor = useRef(-1);
  useEffect(() => {
    if (!initialized || fittedFor.current === loadId) return;
    fittedFor.current = loadId;
    void fitView({ padding: 0.2, maxZoom: 1.2 });
  }, [initialized, loadId, fitView]);

  const onDragOver = useCallback((e: DragEvent) => {
    if (e.dataTransfer.types.includes(DND_MIME)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    }
  }, []);

  const onDrop = useCallback(
    (e: DragEvent) => {
      const type = e.dataTransfer.getData(DND_MIME) as BlockType;
      if (!type || !(type in BLOCK_META)) return;
      e.preventDefault();
      const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      // Snap to the 10 px grid and center the block under the cursor.
      addBlock(type, { x: Math.round((p.x - 50) / 10) * 10, y: Math.round((p.y - 25) / 10) * 10 });
    },
    [addBlock, screenToFlowPosition],
  );

  return (
    <div className="relative min-w-0 flex-1" onDragOver={onDragOver} onDrop={onDrop}>
      <ReactFlow<PlcNodeType, SignalEdgeType>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        defaultEdgeOptions={{ type: 'signal' }}
        forceColorMode="dark"
        snapToGrid
        snapGrid={[10, 10]}
        deleteKeyCode={['Delete', 'Backspace']}
        minZoom={0.2}
        maxZoom={2.5}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#334155" />
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => MINIMAP_COLORS[BLOCK_META[(n.data as PlcNodeType['data']).blockType].group]}
          maskColor="rgba(2, 6, 23, 0.7)"
          className="!bg-slate-900"
        />
        <Controls />
        {loopErrors > 0 && (
          <Panel position="top-center">
            <div className="rounded-md border border-red-700 bg-red-950/90 px-3 py-2 text-xs text-red-200 shadow-lg">
              {t('canvas.loopError')}
            </div>
          </Panel>
        )}
        {revealLayer !== null && (
          <Panel position="top-right">
            <div className="rounded-md border border-violet-700 bg-violet-950/90 px-3 py-1.5 font-mono text-xs text-violet-200">
              {t('canvas.slowMotion', { layer: revealLayer, max: maxLayer })}
            </div>
          </Panel>
        )}
      </ReactFlow>
    </div>
  );
}
