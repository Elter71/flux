/** Main editor screen: palette | canvas | properties, toolbar on top, tables at the bottom. */
import { ReactFlowProvider, useReactFlow } from '@xyflow/react';
import type { BlockType } from '../engine';
import { Canvas } from '../editor/Canvas';
import { Palette } from '../editor/Palette';
import { PropertiesPanel } from '../editor/PropertiesPanel';
import { useDiagramStore } from '../editor/store';
import { useEditorShortcuts } from '../editor/useEditorShortcuts';
import { BottomPanel } from '../ui/BottomPanel';
import { Toolbar } from '../ui/Toolbar';

function EditorLayout() {
  const { screenToFlowPosition } = useReactFlow();
  const addBlock = useDiagramStore((s) => s.addBlock);
  useEditorShortcuts();

  /** Double-click in the palette: drop the block in the middle of the visible canvas. */
  const addAtCenter = (type: BlockType) => {
    const el = document.querySelector('.react-flow');
    const r = el?.getBoundingClientRect();
    const p = r ? screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 };
    addBlock(type, { x: Math.round(p.x / 10) * 10, y: Math.round(p.y / 10) * 10 });
  };

  return (
    <div className="flex h-screen flex-col">
      <Toolbar />
      <div className="flex min-h-0 flex-1">
        <Palette onAdd={addAtCenter} />
        <Canvas />
        <PropertiesPanel />
      </div>
      <BottomPanel />
    </div>
  );
}

export function EditorPage() {
  return (
    <ReactFlowProvider>
      <EditorLayout />
    </ReactFlowProvider>
  );
}
