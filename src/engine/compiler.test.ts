import { describe, expect, it } from 'vitest';
import { buildDiagram, counterExample, startStopExample } from '../examples';
import { compile } from './compiler';
import { emptyDiagram, parseDiagram, serializeDiagram, toIdentifier, uniqueTag } from './diagram';
import { exportST, timeLiteral } from './exportST';
import { truthTable } from './truthTable';

describe('compiler', () => {
  it('orders blocks topologically and assigns layers', () => {
    const p = compile(startStopExample());
    expect(p.ok).toBe(true);
    const idx = (id: string) => p.order.indexOf(id);
    expect(idx('stop')).toBeLessThan(idx('not'));
    expect(idx('not')).toBeLessThan(idx('rs'));
    expect(idx('rs')).toBeLessThan(idx('motor'));
    expect(p.layers.get('start')).toBe(0);
    expect(p.layers.get('rs')).toBe(2); // stop → not → rs
    expect(p.layers.get('motor')).toBe(3);
    expect(p.maxLayer).toBe(3);
  });

  it('rejects a purely combinational loop and reports the involved blocks/wires', () => {
    // Classic "relay" self-holding drawn with gates only: Q = (Start OR Q) AND NOT Stop
    const d = buildDiagram('loop', [
      ['start', 'INPUT', 0, 0], ['stop', 'INPUT', 0, 100], ['not', 'NOT', 100, 100],
      ['or', 'OR', 200, 0], ['and', 'AND', 300, 0], ['out', 'OUTPUT', 400, 0],
    ], [
      ['start.Q', 'or.IN1'], ['and.Q', 'or.IN2'], ['or.Q', 'and.IN1'],
      ['stop.Q', 'not.IN'], ['not.Q', 'and.IN2'], ['and.Q', 'out.IN'],
    ]);
    const p = compile(d);
    expect(p.ok).toBe(false);
    const err = p.errors.find((e) => e.kind === 'combinational-loop')!;
    expect(err).toBeDefined();
    expect(err.blockIds.sort()).toEqual(['and', 'or']);
    expect(err.connectionIds.sort()).toEqual(['w2', 'w3']);
  });

  it('detects a self-loop on a gate', () => {
    const d = buildDiagram('self', [['g', 'OR', 0, 0]], [['g.Q', 'g.IN1']]);
    expect(compile(d).ok).toBe(false);
  });

  it('accepts a loop closed through a memory block and marks the feedback wire', () => {
    const d = buildDiagram('mem', [
      ['start', 'INPUT', 0, 0], ['or', 'OR', 100, 0], ['ton', 'TON', 200, 0], ['out', 'OUTPUT', 300, 0],
    ], [['start.Q', 'or.IN1'], ['ton.Q', 'or.IN2'], ['or.Q', 'ton.IN'], ['ton.Q', 'out.IN']]);
    const p = compile(d);
    expect(p.ok).toBe(true);
    expect([...p.feedback]).toEqual(['w2']);
  });

  it('reports wires to non-existing ports and multiple drivers without failing', () => {
    const d = buildDiagram('bad', [['a', 'INPUT', 0, 0], ['b', 'INPUT', 0, 50], ['g', 'AND', 100, 0]], [
      ['a.Q', 'g.IN1'], ['b.Q', 'g.IN1'], ['a.Q', 'g.IN7'],
    ]);
    const p = compile(d);
    expect(p.ok).toBe(true);
    expect(p.errors.map((e) => e.kind).sort()).toEqual(['dangling-connection', 'multiple-drivers']);
    expect(p.connections).toHaveLength(1);
  });
});

describe('truth table', () => {
  it('enumerates the combinational part', () => {
    const d = buildDiagram('xor', [
      ['a', 'INPUT', 0, 0, { tag: 'A' }], ['b', 'INPUT', 0, 100, { tag: 'B' }],
      ['x', 'XOR', 100, 0], ['n', 'NAND', 100, 100],
      ['o1', 'OUTPUT', 200, 0, { tag: 'Y1' }], ['o2', 'OUTPUT', 200, 100, { tag: 'Y2' }],
    ], [['a.Q', 'x.IN1'], ['b.Q', 'x.IN2'], ['a.Q', 'n.IN1'], ['b.Q', 'n.IN2'], ['x.Q', 'o1.IN'], ['n.Q', 'o2.IN']]);
    const t = truthTable(compile(d));
    expect(t.inputs.map((c) => c.tag)).toEqual(['A', 'B']);
    expect(t.outputs.map((c) => c.tag)).toEqual(['Y1', 'Y2']);
    expect(t.rows.map((r) => r.outputs)).toEqual([[false, true], [true, true], [true, true], [false, false]]);
  });

  it('skips outputs driven through memory blocks', () => {
    const t = truthTable(compile(startStopExample()));
    expect(t.outputs).toHaveLength(0);
    expect(t.sequential.map((c) => c.tag).sort()).toEqual(['Conveyor_Motor', 'Lamp_Running']);
  });

  it('shows logical values for NC inputs', () => {
    const d = buildDiagram('nc', [['s', 'INPUT', 0, 0, { tag: 'Stop', normallyClosed: true }], ['o', 'OUTPUT', 100, 0, { tag: 'Y' }]], [['s.Q', 'o.IN']]);
    const t = truthTable(compile(d));
    expect(t.rows).toEqual([{ inputs: [false], outputs: [false] }, { inputs: [true], outputs: [true] }]);
  });
});

describe('diagram helpers', () => {
  it('round-trips through JSON', () => {
    const d = counterExample();
    expect(parseDiagram(JSON.parse(serializeDiagram(d)))).toEqual(d);
  });
  it('rejects invalid JSON structures', () => {
    expect(() => parseDiagram({ version: 2 })).toThrow();
    expect(() => parseDiagram({ ...emptyDiagram(), blocks: [{ id: 'x', type: 'FOO' }] })).toThrow();
  });
  it('builds identifiers and unique tags', () => {
    // Polish tag names (accents, ł) must become valid IEC identifiers.
    expect(toIdentifier('Czujnik końca taśmy')).toBe('Czujnik_konca_tasmy');
    expect(toIdentifier('1st sensor')).toBe('T_1st_sensor');
    expect(uniqueTag('Input', ['Input', 'Input_2'])).toBe('Input_3');
  });
});

describe('Structured Text export', () => {
  it('formats TIME literals', () => {
    expect(timeLiteral(2000)).toBe('T#2S');
    expect(timeLiteral(1500)).toBe('T#1S500MS');
    expect(timeLiteral(250)).toBe('T#250MS');
  });

  it('exports IEC ST with tag names in scan order', () => {
    const st = exportST(counterExample(), 'iec');
    expect(st).toContain('FUNCTION_BLOCK FB_Box_counter');
    expect(st).toMatch(/Start : BOOL;/);
    expect(st).toMatch(/Conveyor_Motor : BOOL;/);
    expect(st).toContain('CTU_1 : CTU;');
    expect(st).toContain('CTU_1(CU := Sensor_Box, R := Reset_Count, PV := 5);');
    expect(st).toContain('OR_1 := NOT_1 OR CTU_1.Q;');
    expect(st).toContain('RS_1(S := Start, R1 := OR_1);');
    expect(st).toContain('Conveyor_Motor := RS_1.Q1;');
    expect(st.indexOf('NOT_1 :=')).toBeLessThan(st.indexOf('OR_1 :='));
  });

  it('exports TIA Portal SCL', () => {
    const st = exportST(startStopExample(), 'tia');
    expect(st).toContain('FUNCTION_BLOCK "FB_Start_Stop_with_self_holding"');
    expect(st).toContain('BEGIN');
    expect(st).toContain('#RS_1 := NOT #NOT_1 AND (#Start OR #RS_1);');
    expect(st).toContain('#Conveyor_Motor := #RS_1;');
  });
});
