/** Small selector hooks over the simulation store. */
import { signalKey } from '../engine';
import type { BlockState } from '../engine';
import { useSimStore } from './store';

/** Displayed value of an output port (what the canvas shows, slow-motion aware). */
export const useDisplaySignal = (blockId: string, port: string): boolean =>
  useSimStore((s) => s.display[signalKey(blockId, port)] ?? false);

/** Real PLC value of an output port after the last scan. */
export const useRuntimeSignal = (blockId: string, port: string): boolean =>
  useSimStore((s) => s.runtime.signals[signalKey(blockId, port)] ?? false);

const EMPTY: BlockState = {};
export const useBlockState = (blockId: string): BlockState => useSimStore((s) => s.runtime.blocks[blockId] ?? EMPTY);

/** Is the block / connection part of a compile error (e.g. a combinational loop)? */
export const useBlockError = (id: string): boolean => useSimStore((s) => s.program.errors.some((e) => e.blockIds.includes(id)));
export const useConnectionError = (id: string): boolean =>
  useSimStore((s) => s.program.errors.some((e) => e.kind !== 'dangling-connection' && e.connectionIds.includes(id)));

/** Is the connection a feedback wire (reads the previous-scan value)? */
export const useIsFeedback = (id: string): boolean => useSimStore((s) => s.program.feedback.has(id));
