import { describe, expect, it } from 'vitest';
import { evaluateBlock, getPorts, type EvalContext } from './blocks';
import type { Block, BlockParams, BlockState, BlockType } from './types';

const ctx = (dtMs = 10, inputImage: Record<string, boolean> = {}): EvalContext => ({ dtMs, inputImage });
const blk = (type: BlockType, params: BlockParams = {}): Block => ({ id: 'b', type, params, position: { x: 0, y: 0 } });

/** Evaluate a stateless gate for a list of input values. */
function gate(type: BlockType, values: boolean[]): boolean {
  const b = blk(type, { inputs: values.length });
  const inputs = Object.fromEntries(values.map((v, i) => [`IN${i + 1}`, v]));
  return evaluateBlock(b, inputs, {}, ctx()).outputs.Q!;
}

/** Run a stateful block over a sequence of input frames, returning Q per step. */
function run(type: BlockType, params: BlockParams, frames: Record<string, boolean>[], dtMs = 100) {
  const b = blk(type, params);
  let state: BlockState = {};
  return frames.map((f) => {
    const r = evaluateBlock(b, f, state, ctx(dtMs));
    state = r.state;
    return { q: Object.values(r.outputs)[0]!, state };
  });
}

describe('logic gates', () => {
  const combos = [[false, false], [false, true], [true, false], [true, true]];
  it.each([
    ['AND', [false, false, false, true]],
    ['OR', [false, true, true, true]],
    ['XOR', [false, true, true, false]],
    ['NAND', [true, true, true, false]],
    ['NOR', [true, false, false, false]],
  ] as const)('%s 2-input truth table', (type, expected) => {
    expect(combos.map((c) => gate(type, c))).toEqual(expected);
  });

  it('supports up to 8 inputs', () => {
    expect(getPorts(blk('AND', { inputs: 8 })).inputs).toHaveLength(8);
    expect(gate('AND', Array(8).fill(true))).toBe(true);
    expect(gate('AND', [...Array(7).fill(true), false])).toBe(false);
    expect(gate('OR', [...Array(7).fill(false), true])).toBe(true);
  });

  it('clamps the number of inputs to 2..8', () => {
    expect(getPorts(blk('OR', { inputs: 1 })).inputs).toHaveLength(2);
    expect(getPorts(blk('OR', { inputs: 20 })).inputs).toHaveLength(8);
  });

  it('XOR with n inputs is odd parity', () => {
    expect(gate('XOR', [true, true, true])).toBe(true);
    expect(gate('XOR', [true, true, false])).toBe(false);
  });

  it('treats unconnected inputs as 0', () => {
    expect(evaluateBlock(blk('OR', { inputs: 3 }), { IN1: false }, {}, ctx()).outputs.Q).toBe(false);
    expect(evaluateBlock(blk('NOR', { inputs: 3 }), {}, {}, ctx()).outputs.Q).toBe(true);
  });

  it('NOT inverts', () => {
    expect(evaluateBlock(blk('NOT'), { IN: false }, {}, ctx()).outputs.Q).toBe(true);
    expect(evaluateBlock(blk('NOT'), { IN: true }, {}, ctx()).outputs.Q).toBe(false);
  });
});

describe('I/O blocks', () => {
  it('INPUT reads the input image', () => {
    const b = { ...blk('INPUT'), id: 'in1' };
    expect(evaluateBlock(b, {}, {}, ctx(10, { in1: true })).outputs.Q).toBe(true);
    expect(evaluateBlock(b, {}, {}, ctx(10, {})).outputs.Q).toBe(false);
  });
  it('INPUT normally-closed is inverted', () => {
    const b = { ...blk('INPUT', { normallyClosed: true }), id: 'in1' };
    expect(evaluateBlock(b, {}, {}, ctx(10, { in1: false })).outputs.Q).toBe(true);
    expect(evaluateBlock(b, {}, {}, ctx(10, { in1: true })).outputs.Q).toBe(false);
  });
  it('OUTPUT mirrors its input to the virtual Q port', () => {
    expect(evaluateBlock(blk('OUTPUT'), { IN: true }, {}, ctx()).outputs.Q).toBe(true);
  });
});

describe('bistables', () => {
  it('SR is set-dominant', () => {
    const r = run('SR', {}, [{ S1: true }, {}, { R: true }, {}, { S1: true, R: true }]);
    expect(r.map((x) => x.q)).toEqual([true, true, false, false, true]);
  });
  it('RS is reset-dominant', () => {
    const r = run('RS', {}, [{ S: true }, {}, { R1: true }, { S: true, R1: true }, { S: true }]);
    expect(r.map((x) => x.q)).toEqual([true, true, false, false, true]);
  });
});

describe('edge detectors', () => {
  it('R_TRIG gives a single-scan pulse on 0→1', () => {
    const r = run('R_TRIG', {}, [{ CLK: false }, { CLK: true }, { CLK: true }, { CLK: false }, { CLK: true }]);
    expect(r.map((x) => x.q)).toEqual([false, true, false, false, true]);
  });
  it('F_TRIG gives a single-scan pulse on 1→0', () => {
    const r = run('F_TRIG', {}, [{ CLK: false }, { CLK: true }, { CLK: false }, { CLK: false }]);
    expect(r.map((x) => x.q)).toEqual([false, false, true, false]);
  });
});

describe('timers', () => {
  it('TON switches on after PT and resets when IN drops', () => {
    const on = { IN: true };
    const r = run('TON', { pt: 300 }, [on, on, on, on, {}, on], 100);
    expect(r.map((x) => x.q)).toEqual([false, false, true, true, false, false]);
    expect(r.map((x) => x.state.et)).toEqual([100, 200, 300, 300, 0, 100]);
  });

  it('TON is interrupted by a short pulse', () => {
    const r = run('TON', { pt: 300 }, [{ IN: true }, { IN: true }, {}, { IN: true }], 100);
    expect(r.map((x) => x.q)).toEqual([false, false, false, false]);
  });

  it('TOF keeps Q for PT after IN drops', () => {
    const on = { IN: true };
    const r = run('TOF', { pt: 200 }, [{}, on, {}, {}, {}, on], 100);
    expect(r.map((x) => x.q)).toEqual([false, true, true, false, false, true]);
    expect(r.map((x) => x.state.et)).toEqual([0, 0, 100, 200, 200, 0]);
  });

  it('TOF retriggers when IN comes back during off-delay', () => {
    const r = run('TOF', { pt: 300 }, [{ IN: true }, {}, {}, { IN: true }, {}, {}, {}], 100);
    expect(r.map((x) => x.q)).toEqual([true, true, true, true, true, true, false]);
  });
});

describe('counter', () => {
  it('CTU counts rising edges, Q when CV >= PV, R resets with priority', () => {
    const p = { CU: true };
    const r = run('CTU', { pv: 2 }, [p, p, {}, p, {}, p, { CU: true, R: true }, {}]);
    expect(r.map((x) => x.state.cv)).toEqual([1, 1, 1, 2, 2, 3, 0, 0]);
    expect(r.map((x) => x.q)).toEqual([false, false, false, true, true, true, false, false]);
  });
});
