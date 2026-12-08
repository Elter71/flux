/**
 * Block catalogue: ports, defaults and the evaluation function of every block
 * type. Semantics follow IEC 61131-3 standard function blocks (as found in
 * TIA Portal / CODESYS), so logic can be ported 1:1 to FBD/LAD.
 */
import type { Block, BlockParams, BlockPorts, BlockState, BlockType, InputImage, PortDef } from './types';

export const MIN_GATE_INPUTS = 2;
export const MAX_GATE_INPUTS = 8;

/** Multi-input logic gates (configurable number of inputs). */
export const GATE_TYPES = ['AND', 'OR', 'XOR', 'NAND', 'NOR'] as const satisfies readonly BlockType[];
export type GateType = (typeof GATE_TYPES)[number];

export const isGate = (t: BlockType): t is GateType => (GATE_TYPES as readonly BlockType[]).includes(t);

/**
 * Blocks with internal memory. Only these may close a feedback loop – their
 * output in a loop is read with the value from the previous scan, exactly like
 * an instance DB of SR/TON/CTU in a real PLC.
 */
const MEMORY_TYPES: ReadonlySet<BlockType> = new Set(['SR', 'RS', 'R_TRIG', 'F_TRIG', 'TON', 'TOF', 'CTU']);
export const isMemoryBlock = (t: BlockType): boolean => MEMORY_TYPES.has(t);

/** Palette group id (translated in the UI). */
export type BlockGroup = 'io' | 'logic' | 'memory' | 'edges' | 'timers' | 'counters';

/**
 * Static, language-independent metadata used by the palette, node renderer
 * and exporters. Human-readable titles/descriptions live in `src/i18n`.
 */
export interface BlockMeta {
  type: BlockType;
  /** FBD symbol printed inside the block ("&", "≥1", "=1", "SR", ...). */
  symbol: string;
  group: BlockGroup;
  /** Default parameters of a freshly dropped block. */
  defaults: BlockParams;
}

export const BLOCK_META: Record<BlockType, BlockMeta> = {
  INPUT: { type: 'INPUT', symbol: 'I', group: 'io', defaults: { tag: 'Input', mode: 'button', normallyClosed: false } },
  OUTPUT: { type: 'OUTPUT', symbol: 'Q', group: 'io', defaults: { tag: 'Output' } },
  AND: { type: 'AND', symbol: '&', group: 'logic', defaults: { inputs: 2 } },
  OR: { type: 'OR', symbol: '≥1', group: 'logic', defaults: { inputs: 2 } },
  XOR: { type: 'XOR', symbol: '=1', group: 'logic', defaults: { inputs: 2 } },
  NAND: { type: 'NAND', symbol: '&', group: 'logic', defaults: { inputs: 2 } },
  NOR: { type: 'NOR', symbol: '≥1', group: 'logic', defaults: { inputs: 2 } },
  NOT: { type: 'NOT', symbol: '1', group: 'logic', defaults: {} },
  SR: { type: 'SR', symbol: 'SR', group: 'memory', defaults: {} },
  RS: { type: 'RS', symbol: 'RS', group: 'memory', defaults: {} },
  R_TRIG: { type: 'R_TRIG', symbol: 'R_TRIG', group: 'edges', defaults: {} },
  F_TRIG: { type: 'F_TRIG', symbol: 'F_TRIG', group: 'edges', defaults: {} },
  TON: { type: 'TON', symbol: 'TON', group: 'timers', defaults: { pt: 2000 } },
  TOF: { type: 'TOF', symbol: 'TOF', group: 'timers', defaults: { pt: 2000 } },
  CTU: { type: 'CTU', symbol: 'CTU', group: 'counters', defaults: { pv: 5 } },
};

/** Clamp the number of gate inputs into the allowed range. */
export function gateInputCount(params: BlockParams): number {
  const n = Math.round(params.inputs ?? MIN_GATE_INPUTS);
  return Math.min(MAX_GATE_INPUTS, Math.max(MIN_GATE_INPUTS, n));
}

const port = (id: string, label = id): PortDef => ({ id, label });

/** Ports of a block. For gates this depends on the configured number of inputs. */
export function getPorts(block: Pick<Block, 'type' | 'params'>): BlockPorts {
  const { type, params } = block;
  if (isGate(type)) {
    const inputs = Array.from({ length: gateInputCount(params) }, (_, i) => port(`IN${i + 1}`, ''));
    return { inputs, outputs: [port('Q', '')] };
  }
  switch (type) {
    case 'INPUT':
      return { inputs: [], outputs: [port('Q', '')] };
    case 'OUTPUT':
      return { inputs: [port('IN', '')], outputs: [] };
    case 'NOT':
      return { inputs: [port('IN', '')], outputs: [port('Q', '')] };
    case 'SR':
      return { inputs: [port('S1'), port('R')], outputs: [port('Q1')] };
    case 'RS':
      return { inputs: [port('S'), port('R1')], outputs: [port('Q1')] };
    case 'R_TRIG':
    case 'F_TRIG':
      return { inputs: [port('CLK')], outputs: [port('Q')] };
    case 'TON':
    case 'TOF':
      return { inputs: [port('IN')], outputs: [port('Q')] };
    case 'CTU':
      return { inputs: [port('CU'), port('R')], outputs: [port('Q')] };
  }
}

/**
 * Port that represents the "main" result of a block. Used by the animation
 * to decide whether a signal entering a block made it through. For OUTPUT
 * blocks this is the virtual port "Q" carrying the lamp state.
 */
export function primaryOutput(type: BlockType): string {
  return type === 'SR' || type === 'RS' ? 'Q1' : 'Q';
}

/** Context passed to every block evaluation. */
export interface EvalContext {
  /** Duration of the current scan cycle in ms (drives timers). */
  dtMs: number;
  /** Physical input states, keyed by INPUT block id. */
  inputImage: InputImage;
}

export interface EvalResult {
  outputs: Record<string, boolean>;
  state: BlockState;
}

/**
 * Evaluate one block for one scan cycle.
 *
 * @param inputs values of the input ports (unconnected ports are `false`,
 *               like an unwired FBD input in a PLC)
 * @param state  memory from the previous scan (never mutated)
 */
export function evaluateBlock(
  block: Block,
  inputs: Record<string, boolean>,
  state: BlockState,
  ctx: EvalContext,
): EvalResult {
  const inp = (id: string): boolean => inputs[id] ?? false;
  const { type, params } = block;

  if (isGate(type)) {
    const values = Array.from({ length: gateInputCount(params) }, (_, i) => inp(`IN${i + 1}`));
    const ones = values.filter(Boolean).length;
    let q: boolean;
    switch (type) {
      case 'AND': q = ones === values.length; break;
      case 'OR': q = ones > 0; break;
      case 'XOR': q = ones % 2 === 1; break; // IEC: odd parity for n inputs
      case 'NAND': q = ones !== values.length; break;
      case 'NOR': q = ones === 0; break;
    }
    return { outputs: { Q: q }, state };
  }

  switch (type) {
    case 'INPUT': {
      const raw = ctx.inputImage[block.id] ?? false;
      const q = params.normallyClosed ? !raw : raw;
      return { outputs: { Q: q }, state };
    }
    case 'OUTPUT': {
      // Virtual "Q" = lamp state, so the output image is part of the signal table.
      const q = inp('IN');
      return { outputs: { Q: q }, state: { q } };
    }
    case 'NOT':
      return { outputs: { Q: !inp('IN') }, state };

    case 'SR': {
      // Set-dominant bistable: Q1 := S1 OR (NOT R AND Q1)
      const q = inp('S1') || (!inp('R') && (state.q ?? false));
      return { outputs: { Q1: q }, state: { q } };
    }
    case 'RS': {
      // Reset-dominant bistable: Q1 := NOT R1 AND (S OR Q1)
      const q = !inp('R1') && (inp('S') || (state.q ?? false));
      return { outputs: { Q1: q }, state: { q } };
    }

    case 'R_TRIG': {
      const clk = inp('CLK');
      return { outputs: { Q: clk && !(state.prev ?? false) }, state: { prev: clk } };
    }
    case 'F_TRIG': {
      const clk = inp('CLK');
      return { outputs: { Q: !clk && (state.prev ?? false) }, state: { prev: clk } };
    }

    case 'TON': {
      const pt = Math.max(0, params.pt ?? 0);
      if (!inp('IN')) return { outputs: { Q: false }, state: { et: 0, q: false } };
      const et = Math.min(pt, (state.et ?? 0) + ctx.dtMs);
      const q = et >= pt;
      return { outputs: { Q: q }, state: { et, q } };
    }
    case 'TOF': {
      const pt = Math.max(0, params.pt ?? 0);
      if (inp('IN')) return { outputs: { Q: true }, state: { et: 0, q: true } };
      // IN is 0: if Q is still 1 we are timing the off-delay, otherwise idle.
      if (!state.q) return { outputs: { Q: false }, state: { et: state.et ?? 0, q: false } };
      const et = Math.min(pt, (state.et ?? 0) + ctx.dtMs);
      const q = et < pt;
      return { outputs: { Q: q }, state: { et, q } };
    }

    case 'CTU': {
      const pv = params.pv ?? 0;
      const cu = inp('CU');
      const rising = cu && !(state.prev ?? false);
      let cv = state.cv ?? 0;
      if (inp('R')) cv = 0; // reset has priority over counting (IEC)
      else if (rising && cv < Number.MAX_SAFE_INTEGER) cv += 1;
      return { outputs: { Q: cv >= pv }, state: { cv, prev: cu } };
    }
  }
}
