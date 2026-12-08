/**
 * Undo/redo history (pure, framework-agnostic).
 *
 * The history stores snapshots of the state *before* each undoable action.
 * Rapid actions with the same key (typing a tag name, the node- and
 * edge-removal halves of one Delete press) are coalesced into one step, so a
 * single Ctrl+Z reverts what the user perceives as one change.
 */

/** Maximum number of undo steps kept in memory. */
export const HISTORY_LIMIT = 5;
/** Actions with the same key within this window form a single undo step. */
export const COALESCE_MS = 800;

export interface History<T> {
  past: T[];
  future: T[];
  /** Key and time of the last recorded action (for coalescing). */
  lastKey?: string;
  lastAt: number;
}

export const emptyHistory = <T>(): History<T> => ({ past: [], future: [], lastAt: 0 });

/**
 * Record `current` (the state before an action) as a new undo step.
 * Clears the redo stack. Returns the same history when coalesced.
 */
export function record<T>(h: History<T>, current: T, key?: string, now = Date.now(), limit = HISTORY_LIMIT): History<T> {
  if (key !== undefined && key === h.lastKey && now - h.lastAt < COALESCE_MS) {
    // Same action continues – keep the snapshot from before it started.
    return { ...h, future: [], lastAt: now };
  }
  return { past: [...h.past, current].slice(-limit), future: [], lastKey: key, lastAt: now };
}

/** Step back. Returns null when there is nothing to undo. */
export function undo<T>(h: History<T>, current: T): { history: History<T>; state: T } | null {
  const state = h.past.at(-1);
  if (state === undefined) return null;
  return { state, history: { past: h.past.slice(0, -1), future: [current, ...h.future], lastAt: 0 } };
}

/** Step forward again. Returns null when there is nothing to redo. */
export function redo<T>(h: History<T>, current: T): { history: History<T>; state: T } | null {
  const [state, ...future] = h.future;
  if (state === undefined) return null;
  return { state, history: { past: [...h.past, current], future, lastAt: 0 } };
}
