/**
 * Copy/paste of diagram fragments (pure, framework-agnostic).
 *
 * A clip holds the selected blocks plus the wires that run *between* them
 * (wires to unselected blocks would have nothing to attach to after pasting).
 * It is serialized as JSON with a marker, so it can travel through the system
 * clipboard between browser tabs.
 */
import { newId, uniqueTag } from '../engine';
import type { Block, Connection } from '../engine';

export interface Clip {
  flux: 'clip';
  version: 1;
  blocks: Block[];
  connections: Connection[];
}

/** Offset of each successive paste, so copies don't land exactly on top of each other. */
export const PASTE_OFFSET = 40;

/** Build a clip from the selected block ids, or null when nothing is selected. */
export function makeClip(blocks: Block[], connections: Connection[], selected: Set<string>): Clip | null {
  const picked = blocks.filter((b) => selected.has(b.id));
  if (!picked.length) return null;
  return {
    flux: 'clip',
    version: 1,
    blocks: picked,
    connections: connections.filter((c) => selected.has(c.source) && selected.has(c.target)),
  };
}

export const serializeClip = (clip: Clip): string => JSON.stringify(clip);

/** Parse clipboard text; returns null for anything that isn't a Flux clip. */
export function parseClip(text: string): Clip | null {
  try {
    const v = JSON.parse(text) as Partial<Clip>;
    if (v.flux !== 'clip' || !Array.isArray(v.blocks) || !Array.isArray(v.connections)) return null;
    return v as Clip;
  } catch {
    return null;
  }
}

/**
 * Instantiate a clip into an existing diagram: fresh ids, positions shifted by
 * `offset`, and tags renamed when they would clash with existing ones.
 */
export function instantiateClip(clip: Clip, existing: Block[], offset: number): { blocks: Block[]; connections: Connection[] } {
  const ids = new Map<string, string>();
  const tags = existing.map((b) => b.params.tag ?? '');
  const blocks = clip.blocks.map((b) => {
    const id = newId(b.type.toLowerCase());
    ids.set(b.id, id);
    const params = { ...b.params };
    if (params.tag !== undefined) {
      // Copy of "Start_3" becomes "Start_4", not "Start_3_2".
      const base = tags.includes(params.tag) ? params.tag.replace(/_\d+$/, '') : params.tag;
      params.tag = uniqueTag(base, tags);
      tags.push(params.tag);
    }
    return { ...b, id, params, position: { x: b.position.x + offset, y: b.position.y + offset } };
  });
  const connections = clip.connections.flatMap((c) => {
    const source = ids.get(c.source);
    const target = ids.get(c.target);
    return source && target ? [{ ...c, id: newId('w'), source, target }] : [];
  });
  return { blocks, connections };
}
