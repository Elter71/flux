/**
 * PLC scan cycle.
 *
 * A real PLC repeats forever:
 *   1. read inputs   – freeze the physical inputs into the process image (%I),
 *   2. execute       – evaluate the program once, top to bottom,
 *   3. write outputs – copy the output image (%Q) to the physical outputs.
 *
 * `scan()` performs exactly one such cycle and returns a new RuntimeState.
 * It is a pure function: the previous state is never mutated.
 */
import { evaluateBlock, getPorts } from './blocks';
import type { CompiledProgram } from './compiler';
import type { InputImage, RuntimeState } from './types';
import { signalKey } from './types';

/** Fresh "PLC after power-on": all signals 0, all memory cleared. */
export function createRuntime(program: CompiledProgram): RuntimeState {
  const signals: Record<string, boolean> = {};
  for (const b of program.blocks.values()) {
    for (const p of getPorts(b).outputs) signals[signalKey(b.id, p.id)] = false;
    if (b.type === 'OUTPUT') signals[signalKey(b.id, 'Q')] = false;
  }
  return { signals, blocks: {}, cycle: 0, timeMs: 0 };
}

export function scan(program: CompiledProgram, prev: RuntimeState, inputs: InputImage, dtMs: number): RuntimeState {
  // 1. Read inputs: take a snapshot so changes during the cycle are not seen.
  const inputImage: InputImage = { ...inputs };

  // Start from the previous signal table: feedback connections are evaluated
  // before their source block runs, so they naturally read last cycle's value.
  const signals = { ...prev.signals };
  const blocks = { ...prev.blocks };

  // 2. Execute every block in topological order.
  for (const id of program.order) {
    const block = program.blocks.get(id)!;
    const wiring = program.inputWiring.get(id);
    const inValues: Record<string, boolean> = {};
    for (const p of getPorts(block).inputs) {
      const src = wiring?.get(p.id);
      inValues[p.id] = src !== undefined ? (signals[src] ?? false) : false;
    }
    const res = evaluateBlock(block, inValues, blocks[id] ?? {}, { dtMs, inputImage });
    blocks[id] = res.state;
    for (const [port, v] of Object.entries(res.outputs)) signals[signalKey(id, port)] = v;
  }

  // 3. Write outputs: the output image is the virtual "Q" of every OUTPUT block,
  //    already contained in `signals` – the UI reads it from there.
  return { signals, blocks, cycle: prev.cycle + 1, timeMs: prev.timeMs + dtMs };
}

/** Convenience: current value of the lamp of an OUTPUT block. */
export const outputValue = (rt: RuntimeState, blockId: string): boolean => rt.signals[signalKey(blockId, 'Q')] ?? false;
