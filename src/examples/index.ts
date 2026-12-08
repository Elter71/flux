/**
 * Example diagrams, modelled after typical Factory I/O scenes.
 *
 * STOP buttons are wired as normally-closed (NC) contacts, like in Factory I/O
 * and in real machines: the PLC sees 1 while STOP is *not* pressed, so a
 * broken wire stops the machine (fail-safe).
 */
import { BLOCK_META } from '../engine/blocks';
import type { BlockParams, BlockType, Diagram } from '../engine/types';

type BlockSpec = [id: string, type: BlockType, x: number, y: number, params?: BlockParams];
/** Wire written as ["sourceId.port", "targetId.port"]. */
type WireSpec = [from: string, to: string];

/** Small DSL to keep example definitions readable. */
export function buildDiagram(name: string, blocks: BlockSpec[], wires: WireSpec[]): Diagram {
  return {
    version: 1,
    name,
    blocks: blocks.map(([id, type, x, y, params]) => ({ id, type, position: { x, y }, params: { ...BLOCK_META[type].defaults, ...params } })),
    connections: wires.map(([from, to], i) => {
      const [source, sourcePort] = from.split('.') as [string, string];
      const [target, targetPort] = to.split('.') as [string, string];
      return { id: `w${i + 1}`, source, sourcePort, target, targetPort };
    }),
  };
}

export const startStopExample = (): Diagram =>
  buildDiagram(
    'Start-Stop with self-holding',
    [
      ['start', 'INPUT', 40, 60, { tag: 'Start', mode: 'button' }],
      ['stop', 'INPUT', 40, 200, { tag: 'Stop', mode: 'button', normallyClosed: true }],
      ['not', 'NOT', 250, 200],
      ['rs', 'RS', 420, 90],
      ['motor', 'OUTPUT', 650, 60, { tag: 'Conveyor_Motor' }],
      ['lamp', 'OUTPUT', 650, 180, { tag: 'Lamp_Running' }],
    ],
    [
      ['start.Q', 'rs.S'],
      ['stop.Q', 'not.IN'],
      ['not.Q', 'rs.R1'],
      ['rs.Q1', 'motor.IN'],
      ['rs.Q1', 'lamp.IN'],
    ],
  );

export const sensorStopExample = (): Diagram =>
  buildDiagram(
    'Conveyor stopped by a sensor',
    [
      ['start', 'INPUT', 40, 40, { tag: 'Start', mode: 'button' }],
      ['stop', 'INPUT', 40, 160, { tag: 'Stop', mode: 'button', normallyClosed: true }],
      ['sensor', 'INPUT', 40, 300, { tag: 'Sensor_End', mode: 'switch' }],
      ['not', 'NOT', 250, 160],
      ['ton', 'TON', 230, 280, { pt: 1000 }],
      ['or', 'OR', 450, 180, { inputs: 2 }],
      ['rs', 'RS', 620, 60],
      ['motor', 'OUTPUT', 850, 70, { tag: 'Conveyor_Motor' }],
      ['lamp', 'OUTPUT', 850, 300, { tag: 'Lamp_Box_At_End' }],
    ],
    [
      ['start.Q', 'rs.S'],
      ['stop.Q', 'not.IN'],
      ['sensor.Q', 'ton.IN'],
      ['not.Q', 'or.IN1'],
      ['ton.Q', 'or.IN2'],
      ['or.Q', 'rs.R1'],
      ['rs.Q1', 'motor.IN'],
      ['ton.Q', 'lamp.IN'],
    ],
  );

export const counterExample = (): Diagram =>
  buildDiagram(
    'Box counter',
    [
      ['start', 'INPUT', 40, 40, { tag: 'Start', mode: 'button' }],
      ['stop', 'INPUT', 40, 150, { tag: 'Stop', mode: 'button', normallyClosed: true }],
      ['sensor', 'INPUT', 40, 280, { tag: 'Sensor_Box', mode: 'button' }],
      ['reset', 'INPUT', 40, 400, { tag: 'Reset_Count', mode: 'button' }],
      ['not', 'NOT', 250, 150],
      ['ctu', 'CTU', 250, 300, { pv: 5 }],
      ['or', 'OR', 470, 170, { inputs: 2 }],
      ['rs', 'RS', 640, 50],
      ['motor', 'OUTPUT', 870, 60, { tag: 'Conveyor_Motor' }],
      ['full', 'OUTPUT', 870, 320, { tag: 'Lamp_Batch_Full' }],
    ],
    [
      ['start.Q', 'rs.S'],
      ['stop.Q', 'not.IN'],
      ['sensor.Q', 'ctu.CU'],
      ['reset.Q', 'ctu.R'],
      ['not.Q', 'or.IN1'],
      ['ctu.Q', 'or.IN2'],
      ['or.Q', 'rs.R1'],
      ['rs.Q1', 'motor.IN'],
      ['ctu.Q', 'full.IN'],
    ],
  );

export type ExampleId = 'start-stop' | 'sensor-stop' | 'counter';

/** Example catalogue; titles/descriptions are translated in the UI (`examples.<id>`). */
export interface ExampleEntry {
  id: ExampleId;
  create: () => Diagram;
}

export const EXAMPLES: ExampleEntry[] = [
  { id: 'start-stop', create: startStopExample },
  { id: 'sensor-stop', create: sensorStopExample },
  { id: 'counter', create: counterExample },
];
