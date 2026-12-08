import { describe, expect, it } from 'vitest';
import type { Block, Connection } from '../engine';
import { instantiateClip, makeClip, parseClip, serializeClip } from './clipboard';

const blocks: Block[] = [
  { id: 'a', type: 'INPUT', params: { tag: 'Start', mode: 'button' }, position: { x: 0, y: 0 } },
  { id: 'b', type: 'AND', params: { inputs: 2 }, position: { x: 200, y: 0 } },
  { id: 'c', type: 'OUTPUT', params: { tag: 'Lamp' }, position: { x: 400, y: 0 } },
];
const connections: Connection[] = [
  { id: 'w1', source: 'a', sourcePort: 'Q', target: 'b', targetPort: 'IN1' },
  { id: 'w2', source: 'b', sourcePort: 'Q', target: 'c', targetPort: 'IN' },
];

describe('clipboard', () => {
  it('returns null when nothing is selected', () => {
    expect(makeClip(blocks, connections, new Set())).toBeNull();
  });

  it('keeps only wires between selected blocks', () => {
    const clip = makeClip(blocks, connections, new Set(['a', 'b']))!;
    expect(clip.blocks.map((b) => b.id)).toEqual(['a', 'b']);
    expect(clip.connections.map((c) => c.id)).toEqual(['w1']);
  });

  it('round-trips through text and rejects foreign text', () => {
    const clip = makeClip(blocks, connections, new Set(['a']))!;
    expect(parseClip(serializeClip(clip))).toEqual(clip);
    expect(parseClip('hello')).toBeNull();
    expect(parseClip('{"blocks":[]}')).toBeNull();
  });

  it('pastes with new ids, offset positions, remapped wires and unique tags', () => {
    const clip = makeClip(blocks, connections, new Set(['a', 'b']))!;
    const out = instantiateClip(clip, blocks, 40);
    expect(out.blocks).toHaveLength(2);
    expect(out.blocks.every((b) => !['a', 'b', 'c'].includes(b.id))).toBe(true);
    expect(out.blocks[0]!.position).toEqual({ x: 40, y: 40 });
    expect(out.blocks[0]!.params.tag).toBe('Start_2');
    const [w] = out.connections;
    expect(w!.id).not.toBe('w1');
    expect(w!.source).toBe(out.blocks[0]!.id);
    expect(w!.target).toBe(out.blocks[1]!.id);
  });

  it('gives every pasted copy its own tag', () => {
    const clip = makeClip(blocks, connections, new Set(['a']))!;
    const two = { ...clip, blocks: [clip.blocks[0]!, { ...clip.blocks[0]!, id: 'a2' }] };
    const out = instantiateClip(two, blocks, 0);
    expect(out.blocks.map((b) => b.params.tag)).toEqual(['Start_2', 'Start_3']);
  });

  it('continues the numeric suffix instead of nesting it', () => {
    const existing = [...blocks, { ...blocks[0]!, id: 'a2', params: { ...blocks[0]!.params, tag: 'Start_2' } }];
    const clip = makeClip(existing, [], new Set(['a2']))!;
    expect(instantiateClip(clip, existing, 0).blocks[0]!.params.tag).toBe('Start_3');
  });
});
