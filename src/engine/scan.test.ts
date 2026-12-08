import { describe, expect, it } from 'vitest';
import { counterExample, sensorStopExample, startStopExample, buildDiagram } from '../examples';
import { compile } from './compiler';
import { createRuntime, outputValue, scan } from './scan';
import type { Diagram, InputImage, RuntimeState } from './types';

/** Tiny harness: a "PLC" running a diagram with a fixed cycle time. */
function plc(diagram: Diagram, cycleMs = 10) {
  const program = compile(diagram);
  expect(program.ok).toBe(true);
  let rt: RuntimeState = createRuntime(program);
  const inputs: InputImage = {};
  return {
    set(id: string, v: boolean) { inputs[id] = v; },
    cycle(n = 1) { for (let i = 0; i < n; i++) rt = scan(program, rt, inputs, cycleMs); },
    /** Press a momentary button for one scan and release it. */
    tap(id: string) { inputs[id] = true; this.cycle(); inputs[id] = false; this.cycle(); },
    out: (id: string) => outputValue(rt, id),
    get rt() { return rt; },
  };
}

describe('scan cycle', () => {
  it('evaluates a chain in a single scan (topological order)', () => {
    const d = buildDiagram('chain', [
      ['a', 'INPUT', 0, 0], ['n1', 'NOT', 100, 0], ['n2', 'NOT', 200, 0], ['n3', 'NOT', 300, 0], ['o', 'OUTPUT', 400, 0],
    ], [['a.Q', 'n1.IN'], ['n1.Q', 'n2.IN'], ['n2.Q', 'n3.IN'], ['n3.Q', 'o.IN']]);
    const p = plc(d);
    p.cycle();
    expect(p.out('o')).toBe(true); // NOT NOT NOT 0 = 1, without delays
    p.set('a', true);
    p.cycle();
    expect(p.out('o')).toBe(false);
  });

  it('counts cycles and simulated time', () => {
    const p = plc(startStopExample(), 50);
    p.cycle(4);
    expect(p.rt.cycle).toBe(4);
    expect(p.rt.timeMs).toBe(200);
  });

  it('does not mutate the previous state', () => {
    const program = compile(startStopExample());
    const rt0 = createRuntime(program);
    const snapshot = JSON.stringify(rt0);
    scan(program, rt0, { start: true }, 10);
    expect(JSON.stringify(rt0)).toBe(snapshot);
  });
});

describe('example: start/stop with self-holding (motor)', () => {
  it('starts on Start, holds after release, stops on Stop (NC)', () => {
    const p = plc(startStopExample());
    p.cycle();
    expect(p.out('motor')).toBe(false);

    p.tap('start');
    expect(p.out('motor')).toBe(true); // latched after releasing Start
    expect(p.out('lamp')).toBe(true); // branch drives both outputs
    p.cycle(10);
    expect(p.out('motor')).toBe(true);

    p.tap('stop'); // pressing NC Stop opens the contact → reset
    expect(p.out('motor')).toBe(false);
  });

  it('Stop wins when both buttons are pressed (reset-dominant)', () => {
    const p = plc(startStopExample());
    p.set('start', true);
    p.set('stop', true);
    p.cycle();
    expect(p.out('motor')).toBe(false);
  });
});

describe('example: conveyor stopped by sensor', () => {
  it('stops after the sensor is active for PT', () => {
    const p = plc(sensorStopExample(), 100);
    p.tap('start');
    expect(p.out('motor')).toBe(true);
    p.set('sensor', true);
    p.cycle(9); // 900 ms < 1000 ms
    expect(p.out('motor')).toBe(true);
    p.cycle(1);
    expect(p.out('motor')).toBe(false);
    expect(p.out('lamp')).toBe(true);
  });
});

describe('example: package counter', () => {
  it('stops the conveyor after 5 packages, reset clears the counter', () => {
    const p = plc(counterExample());
    p.tap('start');
    for (let i = 0; i < 4; i++) p.tap('sensor');
    expect(p.out('motor')).toBe(true);
    expect(p.out('full')).toBe(false);
    p.tap('sensor');
    expect(p.out('full')).toBe(true);
    expect(p.out('motor')).toBe(false);
    expect(p.rt.blocks.ctu?.cv).toBe(5);

    p.tap('reset');
    expect(p.out('full')).toBe(false);
    p.tap('start');
    expect(p.out('motor')).toBe(true);
  });
});

describe('feedback through memory', () => {
  /** Toggle (impulse relay): each press of the button flips the output. */
  const toggle = () =>
    buildDiagram('toggle', [
      ['btn', 'INPUT', 0, 0],
      ['trig', 'R_TRIG', 100, 0],
      ['notq', 'NOT', 200, 100],
      ['set', 'AND', 300, 0],
      ['rst', 'AND', 300, 100],
      ['sr', 'SR', 400, 0],
      ['o', 'OUTPUT', 500, 0],
    ], [
      ['btn.Q', 'trig.CLK'],
      ['trig.Q', 'set.IN1'], ['notq.Q', 'set.IN2'],
      ['trig.Q', 'rst.IN1'], ['sr.Q1', 'rst.IN2'],
      ['sr.Q1', 'notq.IN'],
      ['set.Q', 'sr.S1'], ['rst.Q', 'sr.R'],
      ['sr.Q1', 'o.IN'],
    ]);

  it('reads the previous-scan value of the memory block in the loop', () => {
    const p = plc(toggle());
    p.cycle();
    expect(p.out('o')).toBe(false);
    p.set('btn', true); p.cycle(3); p.set('btn', false); p.cycle(3);
    expect(p.out('o')).toBe(true);
    p.set('btn', true); p.cycle(3); p.set('btn', false); p.cycle(3);
    expect(p.out('o')).toBe(false);
  });
});
