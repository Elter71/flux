/**
 * Custom React Flow node rendering every PLC block in FBD style:
 * a rectangle with the IEC symbol ("&", "≥1", "=1", "SR", "TON", ...),
 * ports coloured by their current value (1 = green, 0 = grey) and a short
 * pulse whenever the block output changes.
 */
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { BLOCK_META, getPorts, isGate, primaryOutput, signalKey } from '../engine';
import type { BlockParams, BlockType } from '../engine';
import { useT } from '../i18n';
import { useBlockError, useBlockState, useDisplaySignal } from '../sim/hooks';
import { useSimStore } from '../sim/store';
import type { PlcNode as PlcNodeType } from './store';

/** Vertical distance between ports. */
const ROW = 24;
const PAD_Y = 10;

const widthOf = (type: BlockType): number => {
  if (isGate(type)) return 64;
  if (type === 'NOT') return 56;
  if (type === 'INPUT' || type === 'OUTPUT') return 128;
  return 112;
};

/** Gates with an inverted output get the FBD negation bubble. */
const NEGATED: ReadonlySet<BlockType> = new Set(['NAND', 'NOR', 'NOT']);

function PlcNodeComponent({ id, data, selected }: NodeProps<PlcNodeType>) {
  const { blockType, params } = data;
  const ports = getPorts({ type: blockType, params });
  const updateNodeInternals = useUpdateNodeInternals();

  // Handles changed (e.g. number of gate inputs) → let React Flow re-measure them.
  const handleSignature = ports.inputs.length * 100 + ports.outputs.length;
  useEffect(() => updateNodeInternals(id), [id, handleSignature, updateNodeInternals]);

  // Values shown on input ports = displayed value of the driving output.
  const inputValues = useSimStore(
    useShallow((s) =>
      ports.inputs.map((p) => {
        const k = s.program.inputWiring.get(id)?.get(p.id);
        return k ? (s.display[k] ?? false) : false;
      }),
    ),
  );
  const outputValues = useSimStore(useShallow((s) => ports.outputs.map((p) => s.display[signalKey(id, p.id)] ?? false)));
  const mainOut = useDisplaySignal(id, primaryOutput(blockType));
  const hasError = useBlockError(id);

  // Pulse when the main output changes (skipped on first render).
  const [pulse, setPulse] = useState(0);
  const prevOut = useRef(mainOut);
  useEffect(() => {
    if (prevOut.current !== mainOut) setPulse((p) => p + 1);
    prevOut.current = mainOut;
  }, [mainOut]);

  const rows = Math.max(ports.inputs.length, ports.outputs.length, blockType === 'INPUT' || blockType === 'OUTPUT' ? 2 : 1);
  const height = PAD_Y * 2 + rows * ROW + (hasBody(blockType) ? 18 : 0);
  const width = widthOf(blockType);
  const portTop = (i: number, count: number) => {
    // Center ports vertically when one side has fewer of them.
    const offset = ((rows - count) * ROW) / 2;
    return PAD_Y + offset + i * ROW + ROW / 2;
  };

  const meta = BLOCK_META[blockType];
  const label = blockType === 'INPUT' || blockType === 'OUTPUT' ? params.tag : undefined;

  return (
    <div
      className={[
        'plc-node relative rounded-md border bg-slate-800/95 shadow-lg transition-colors',
        mainOut ? 'border-emerald-500/70' : 'border-slate-600',
        selected ? 'ring-2 ring-sky-400' : '',
        hasError ? 'ring-2 ring-red-500 border-red-500' : '',
      ].join(' ')}
      style={{ width, height }}
    >
      {pulse > 0 && <div key={pulse} className="pulse-ring pointer-events-none absolute -inset-1 rounded-lg" />}

      {label !== undefined && (
        <div className="absolute -top-5 left-0 right-0 truncate text-center font-mono text-[11px] font-semibold text-sky-300" title={label}>
          {label}
        </div>
      )}

      <div className="flex h-full flex-col items-center justify-center px-3">
        <BlockBody id={id} type={blockType} params={params} symbol={meta.symbol} on={mainOut} />
      </div>

      {ports.inputs.map((p, i) => (
        <PortHandle key={p.id} kind="target" id={p.id} label={p.label} top={portTop(i, ports.inputs.length)} on={inputValues[i] ?? false} />
      ))}
      {ports.outputs.map((p, i) => (
        <PortHandle key={p.id} kind="source" id={p.id} label={p.label} top={portTop(i, ports.outputs.length)} on={outputValues[i] ?? false} negated={NEGATED.has(blockType)} />
      ))}
    </div>
  );
}

const hasBody = (t: BlockType) => t === 'TON' || t === 'TOF' || t === 'CTU';

function PortHandle({ kind, id, label, top, on, negated }: { kind: 'source' | 'target'; id: string; label: string; top: number; on: boolean; negated?: boolean }) {
  const left = kind === 'target';
  return (
    <>
      <Handle
        type={kind}
        id={id}
        position={left ? Position.Left : Position.Right}
        style={{ top }}
        className={on ? 'handle-on' : 'handle-off'}
        title={`${id} = ${on ? 1 : 0}`}
      />
      {label && (
        <span
          className={`pointer-events-none absolute -translate-y-1/2 font-mono text-[10px] ${on ? 'text-emerald-300' : 'text-slate-400'} ${left ? 'left-1.5' : 'right-1.5'}`}
          style={{ top }}
        >
          {label}
        </span>
      )}
      {negated && (
        <span
          className={`pointer-events-none absolute right-0 h-2 w-2 -translate-y-1/2 translate-x-1/2 rounded-full border ${on ? 'border-emerald-400 bg-slate-900' : 'border-slate-400 bg-slate-900'}`}
          style={{ top, marginRight: -1 }}
        />
      )}
    </>
  );
}

/** Center content of the block, type-specific. */
function BlockBody({ id, type, params, symbol, on }: { id: string; type: BlockType; params: BlockParams; symbol: string; on: boolean }): ReactNode {
  const state = useBlockState(id);
  const t = useT();

  switch (type) {
    case 'INPUT':
      return <InputControl id={id} params={params} on={on} />;
    case 'OUTPUT':
      return (
        <div className="flex items-center gap-2">
          <div className={`h-7 w-7 rounded-full border-2 transition-all duration-150 ${on ? 'lamp-on border-emerald-200 bg-emerald-400' : 'border-slate-500 bg-slate-700'}`} />
          <span className={`font-mono text-xs ${on ? 'text-emerald-300' : 'text-slate-500'}`}>{on ? t('node.on') : t('node.off')}</span>
        </div>
      );
    case 'TON':
    case 'TOF': {
      const pt = params.pt ?? 0;
      const et = state.et ?? 0;
      return (
        <div className="flex w-full flex-col items-center gap-1">
          <span className="font-mono text-sm font-bold text-slate-100">{symbol}</span>
          <div className="h-1.5 w-full overflow-hidden rounded bg-slate-700" title={`ET ${et} / PT ${pt} ms`}>
            <div className="h-full bg-amber-400 transition-[width] duration-75" style={{ width: `${pt ? Math.min(100, (et / pt) * 100) : 0}%` }} />
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            {(et / 1000).toFixed(2)} / {(pt / 1000).toFixed(2)} s
          </span>
        </div>
      );
    }
    case 'CTU':
      return (
        <div className="flex flex-col items-center gap-0.5">
          <span className="font-mono text-sm font-bold text-slate-100">{symbol}</span>
          <span className="font-mono text-[11px] text-amber-300">
            CV {state.cv ?? 0} / PV {params.pv ?? 0}
          </span>
        </div>
      );
    default:
      return <span className={`font-mono font-bold ${symbol.length > 2 ? 'text-xs' : 'text-lg'} ${on ? 'text-emerald-300' : 'text-slate-100'}`}>{symbol}</span>;
  }
}

/** Clickable push button / toggle switch inside an INPUT block. */
function InputControl({ id, params, on }: { id: string; params: BlockParams; on: boolean }) {
  const pressed = useSimStore((s) => s.inputs[id] ?? false);
  const setInput = useSimStore((s) => s.setInput);
  const isButton = params.mode !== 'switch';
  const t = useT();

  const common = 'nodrag nopan cursor-pointer select-none rounded font-mono text-[11px] font-semibold transition-colors';
  return (
    <div className="flex flex-col items-center gap-1">
      {isButton ? (
        <button
          className={`${common} px-3 py-1 ${pressed ? 'translate-y-px bg-sky-500 text-white shadow-inner' : 'bg-slate-600 text-slate-100 shadow hover:bg-slate-500'}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setInput(id, true);
          }}
          onPointerUp={() => setInput(id, false)}
          onPointerCancel={() => setInput(id, false)}
          title={t('node.buttonTitle')}
        >
          {pressed ? t('node.pressed') : t('node.button')}
        </button>
      ) : (
        <button className={`${common} flex h-5 w-10 items-center rounded-full p-0.5 ${pressed ? 'bg-sky-500' : 'bg-slate-600'}`} onClick={() => setInput(id, !pressed)} title={t('node.switchTitle')}>
          <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${pressed ? 'translate-x-5' : ''}`} />
        </button>
      )}
      <span className="font-mono text-[10px] text-slate-400">
        {params.normallyClosed ? 'NC' : 'NO'} · {t('node.plc')}: <b className={on ? 'text-emerald-300' : 'text-slate-400'}>{on ? 1 : 0}</b>
      </span>
    </div>
  );
}

export const PlcNode = memo(PlcNodeComponent);
