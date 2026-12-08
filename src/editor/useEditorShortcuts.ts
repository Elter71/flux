/**
 * Global editor shortcuts:
 *   Ctrl+Z / ⌘Z               – undo
 *   Ctrl+Shift+Z / ⌘⇧Z, Ctrl+Y – redo
 *   Ctrl+C / Ctrl+X / Ctrl+V   – copy / cut / paste selected blocks
 *   Ctrl+D                     – duplicate selected blocks
 * Ignored while typing in a form field, so text inputs keep their native behaviour.
 *
 * Copy/paste goes through the browser's `copy`/`cut`/`paste` events, which
 * work even on plain-http pages (e.g. over Tailscale) where
 * `navigator.clipboard` is unavailable. Clips can therefore be pasted into
 * another tab. An in-memory copy is kept as a fallback for browsers that don't
 * fire those events without a text selection (Safari).
 */
import { useEffect } from 'react';
import { useDiagramStore } from './store';

const isEditable = (el: EventTarget | null): boolean =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/** True when the user has selected page text – then Ctrl+C copies that text, not blocks. */
const hasTextSelection = (): boolean => {
  const sel = window.getSelection();
  return !!sel && !sel.isCollapsed && sel.toString().length > 0;
};

export function useEditorShortcuts(): void {
  useEffect(() => {
    /** Last copied clip (fallback when the system clipboard isn't reachable). */
    let memory: string | null = null;
    /** Clip produced by the current Ctrl+C/X key press, written by the copy/cut event. */
    let pending: string | null = null;
    let pasteHandled = true;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || isEditable(e.target)) return;
      const key = e.key.toLowerCase();
      const store = useDiagramStore.getState();

      if (key === 'c' || key === 'x') {
        if (hasTextSelection()) return;
        pending = key === 'c' ? store.copySelection() : store.cutSelection();
        if (pending) memory = pending;
        // No preventDefault: let the browser fire `copy`/`cut`, which fills the system clipboard.
        return;
      }
      if (key === 'v') {
        // If no `paste` event follows (some browsers), paste the in-memory clip.
        pasteHandled = false;
        setTimeout(() => {
          if (!pasteHandled && memory) useDiagramStore.getState().paste(memory);
          pasteHandled = true;
        }, 50);
        return;
      }

      if (key === 'z' && !e.shiftKey) store.undo();
      else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) store.redo();
      else if (key === 'd' && !e.shiftKey) store.duplicate();
      else return;
      e.preventDefault();
    };

    const onCopyOrCut = (e: ClipboardEvent) => {
      if (!pending || isEditable(e.target)) return;
      e.clipboardData?.setData('text/plain', pending);
      e.preventDefault();
      pending = null;
    };

    const onPaste = (e: ClipboardEvent) => {
      if (isEditable(e.target)) return;
      pasteHandled = true;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      const store = useDiagramStore.getState();
      // A Flux clip from the clipboard (maybe another tab) wins; otherwise our own last copy.
      if (store.paste(text) || (memory && store.paste(memory))) e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('copy', onCopyOrCut);
    document.addEventListener('cut', onCopyOrCut);
    document.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('copy', onCopyOrCut);
      document.removeEventListener('cut', onCopyOrCut);
      document.removeEventListener('paste', onPaste);
    };
  }, []);
}
