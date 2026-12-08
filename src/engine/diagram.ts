/**
 * Diagram helpers: creation, tag naming and JSON (de)serialisation with
 * validation, so a broken file or localStorage entry never crashes the app.
 */
import { BLOCK_META } from './blocks';
import type { Block, BlockType, Connection, Diagram } from './types';

const BLOCK_TYPES = Object.keys(BLOCK_META) as BlockType[];

export const emptyDiagram = (name = 'New diagram'): Diagram => ({ version: 1, name, blocks: [], connections: [] });

/** Short random id, good enough for local diagrams. */
export const newId = (prefix: string): string => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;

/**
 * Make a string a valid IEC 61131-3 identifier: letters, digits, single
 * underscores, not starting with a digit.
 */
export function toIdentifier(name: string): string {
  let id = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip accents (ą → a)
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .replace(/[^A-Za-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  if (!id) id = 'Tag';
  if (/^[0-9]/.test(id)) id = `T_${id}`;
  return id;
}

/** Suggest a unique tag like "Input_3" given already used tags. */
export function uniqueTag(base: string, used: Iterable<string>): string {
  const taken = new Set(used);
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}_${i}`)) return `${base}_${i}`;
}

/** Create a block with default parameters (and a unique tag for I/O). */
export function createBlock(type: BlockType, position: { x: number; y: number }, existing: Block[] = []): Block {
  const params = { ...BLOCK_META[type].defaults };
  if (params.tag !== undefined) params.tag = uniqueTag(params.tag, existing.map((b) => b.params.tag ?? ''));
  return { id: newId(type.toLowerCase()), type, params, position };
}

// ---- JSON --------------------------------------------------------------------

export class DiagramParseError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Parse and validate a diagram from unknown JSON. Throws DiagramParseError. */
export function parseDiagram(json: unknown): Diagram {
  if (!isObj(json)) throw new DiagramParseError('The file does not contain a JSON object.');
  if (json.version !== 1) throw new DiagramParseError(`Unsupported diagram version: ${String(json.version)}`);
  if (!Array.isArray(json.blocks) || !Array.isArray(json.connections)) throw new DiagramParseError('Missing "blocks" / "connections" arrays.');

  const blocks: Block[] = json.blocks.map((b, i) => {
    if (!isObj(b) || typeof b.id !== 'string' || !BLOCK_TYPES.includes(b.type as BlockType))
      throw new DiagramParseError(`Invalid block #${i}.`);
    const pos = isObj(b.position) ? b.position : {};
    return {
      id: b.id,
      type: b.type as BlockType,
      params: isObj(b.params) ? (b.params as Block['params']) : {},
      position: { x: Number(pos.x) || 0, y: Number(pos.y) || 0 },
    };
  });
  const connections: Connection[] = json.connections.map((c, i) => {
    if (!isObj(c) || ![c.id, c.source, c.sourcePort, c.target, c.targetPort].every((v) => typeof v === 'string'))
      throw new DiagramParseError(`Invalid connection #${i}.`);
    return c as unknown as Connection;
  });
  return { version: 1, name: typeof json.name === 'string' ? json.name : 'Diagram', blocks, connections };
}

export const serializeDiagram = (d: Diagram): string => JSON.stringify(d, null, 2);

/** Auto-assigned S7-style I/O address for the n-th input/output: 0 → %I0.0, 9 → %I1.1. */
export const ioAddress = (kind: 'I' | 'Q', index: number): string => `%${kind}${Math.floor(index / 8)}.${index % 8}`;
