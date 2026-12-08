/**
 * Truth-table generator for the combinational part of a diagram.
 *
 * For each OUTPUT block we walk the wiring backwards. If the cone of influence
 * contains only INPUTs and stateless gates, the output is a pure Boolean
 * function and gets a column in the table. Outputs that depend on memory
 * blocks (SR, timers, ...) are reported as sequential and skipped.
 */
import { isMemoryBlock } from './blocks';
import type { CompiledProgram } from './compiler';
import { createRuntime, scan } from './scan';
import { signalKey } from './types';

export interface TruthColumn {
  id: string;
  tag: string;
}

export interface TruthTable {
  inputs: TruthColumn[];
  outputs: TruthColumn[];
  /** Outputs excluded because they depend on blocks with memory. */
  sequential: TruthColumn[];
  rows: { inputs: boolean[]; outputs: boolean[] }[];
  /** Set when there are too many inputs to enumerate. */
  truncated: boolean;
}

export const MAX_TRUTH_INPUTS = 10;

export function truthTable(program: CompiledProgram): TruthTable {
  const col = (id: string): TruthColumn => ({ id, tag: program.blocks.get(id)?.params.tag ?? id });
  const sources = new Map<string, string[]>();
  for (const c of program.connections) (sources.get(c.target) ?? sources.set(c.target, []).get(c.target)!).push(c.source);

  const outputs: TruthColumn[] = [];
  const sequential: TruthColumn[] = [];
  const inputSet = new Set<string>();

  const outputBlocks = [...program.blocks.values()].filter((b) => b.type === 'OUTPUT');
  for (const out of outputBlocks) {
    const seen = new Set<string>();
    const stack = [out.id];
    const coneInputs: string[] = [];
    let isSequential = false;
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const b = program.blocks.get(id)!;
      if (isMemoryBlock(b.type)) { isSequential = true; break; }
      if (b.type === 'INPUT') coneInputs.push(id);
      stack.push(...(sources.get(id) ?? []));
    }
    if (isSequential) sequential.push(col(out.id));
    else { outputs.push(col(out.id)); coneInputs.forEach((i) => inputSet.add(i)); }
  }

  // Order input columns like the diagram (top to bottom), which matches how people draw I/O.
  const inputs = [...inputSet]
    .sort((a, b) => program.blocks.get(a)!.position.y - program.blocks.get(b)!.position.y)
    .map(col);

  const truncated = inputs.length > MAX_TRUTH_INPUTS;
  const rows: TruthTable['rows'] = [];
  if (!truncated && outputs.length && program.ok) {
    const base = createRuntime(program);
    for (let mask = 0; mask < 1 << inputs.length; mask++) {
      // MSB = first column, like a textbook truth table.
      const values = inputs.map((_, i) => Boolean(mask & (1 << (inputs.length - 1 - i))));
      const image: Record<string, boolean> = {};
      inputs.forEach((c, i) => {
        // Table shows the *logical* value seen by the program; invert for NC contacts.
        const nc = program.blocks.get(c.id)!.params.normallyClosed ?? false;
        image[c.id] = nc ? !values[i] : values[i]!;
      });
      const rt = scan(program, base, image, 0);
      rows.push({ inputs: values, outputs: outputs.map((o) => rt.signals[signalKey(o.id, 'Q')] ?? false) });
    }
  }
  return { inputs, outputs, sequential, rows, truncated };
}
