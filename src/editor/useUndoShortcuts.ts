/**
 * Global undo/redo shortcuts:
 *   Ctrl+Z / ⌘Z               – undo
 *   Ctrl+Shift+Z / ⌘⇧Z, Ctrl+Y – redo
 * Ignored while typing in a form field, so text inputs keep their native undo.
 */
import { useEffect } from 'react';
import { useDiagramStore } from './store';

const isEditable = (el: EventTarget | null): boolean =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

export function useUndoShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || isEditable(e.target)) return;
      const key = e.key.toLowerCase();
      const { undo, redo } = useDiagramStore.getState();
      if (key === 'z' && !e.shiftKey) undo();
      else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
