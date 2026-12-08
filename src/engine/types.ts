/**
 * Core data model of the PLC logic diagram.
 *
 * This module is pure TypeScript – no React, no DOM – so the whole engine can
 * be unit-tested and reused (e.g. by the ST exporter) independently of the UI.
 */

/** Every block type supported by the simulator. Names follow IEC 61131-3 where one exists. */
export type BlockType =
  | 'INPUT'
  | 'OUTPUT'
  | 'AND'
  | 'OR'
  | 'XOR'
  | 'NAND'
  | 'NOR'
  | 'NOT'
  | 'SR'
  | 'RS'
  | 'R_TRIG'
  | 'F_TRIG'
  | 'TON'
  | 'TOF'
  | 'CTU';

/** How a digital input behaves when clicked in the UI. */
export type InputMode = 'switch' | 'button';

/**
 * Block parameters. Only the fields relevant to a given block type are used;
 * everything is optional so diagrams stay forward/backward compatible in JSON.
 */
export interface BlockParams {
  /** Tag name, e.g. "Sensor_Start" (INPUT/OUTPUT). Other blocks use it as instance name. */
  tag?: string;
  /** INPUT: toggle switch or momentary push button. */
  mode?: InputMode;
  /**
   * INPUT: normally-closed contact. The PLC sees 1 while the button is *not*
   * pressed – typical for STOP buttons and the Factory I/O "Stop" pushbutton.
   */
  normallyClosed?: boolean;
  /** Logic gates: number of inputs (2–8). */
  inputs?: number;
  /** TON/TOF: preset time in milliseconds. */
  pt?: number;
  /** CTU: preset value. */
  pv?: number;
}

export interface Block {
  id: string;
  type: BlockType;
  params: BlockParams;
  /** Canvas position – irrelevant for the engine, stored for persistence. */
  position: { x: number; y: number };
}

/** A wire from one block output port to one block input port. */
export interface Connection {
  id: string;
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}

/** Serialisable diagram (what goes to localStorage / JSON files). */
export interface Diagram {
  /** Schema version, bumped on breaking changes of the JSON format. */
  version: 1;
  name: string;
  blocks: Block[];
  connections: Connection[];
}

/** Description of a single block port. */
export interface PortDef {
  /** Port id, also used as React Flow handle id, e.g. "IN1", "S1", "Q". */
  id: string;
  /** Label printed next to the port (may be empty for gates). */
  label: string;
}

export interface BlockPorts {
  inputs: PortDef[];
  outputs: PortDef[];
}

/** Internal memory of a single block instance, persisted between scans. */
export interface BlockState {
  /** Latched output (SR/RS/timers/counter). */
  q?: boolean;
  /** Edge-detection memory: value of the monitored input in the previous scan. */
  prev?: boolean;
  /** Timers: elapsed time in ms. */
  et?: number;
  /** Counter: current value. */
  cv?: number;
}

/** Key of a signal in the signal table: `${blockId}:${portId}`. */
export type SignalKey = string;

export const signalKey = (blockId: string, portId: string): SignalKey => `${blockId}:${portId}`;

/**
 * Runtime state of the "PLC". Immutable from the outside: `scan()` returns a
 * fresh object every cycle, which plays nicely with React/Zustand.
 */
export interface RuntimeState {
  /** Value of every output port, i.e. of every wire source. */
  signals: Record<SignalKey, boolean>;
  /** Per-block memory. */
  blocks: Record<string, BlockState>;
  /** Number of completed scan cycles. */
  cycle: number;
  /** Simulated PLC time in ms (sum of all cycle times). */
  timeMs: number;
}

/** External process image: value of every INPUT block (physical button state), by block id. */
export type InputImage = Record<string, boolean>;

/** A diagnostics entry produced by the compiler. */
export interface CompileError {
  kind: 'combinational-loop' | 'unknown-block' | 'dangling-connection' | 'multiple-drivers';
  /** English description (the UI translates by `kind` + `params`). */
  message: string;
  /** Values for the translated message, e.g. { port: 'IN1', block: 'and_1' }. */
  params?: Record<string, string>;
  /** Blocks involved – highlighted in the editor. */
  blockIds: string[];
  /** Connections involved – highlighted in the editor. */
  connectionIds: string[];
}
