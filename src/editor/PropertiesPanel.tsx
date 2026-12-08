/** Right sidebar: parameters of the selected block. */
import { useShallow } from 'zustand/react/shallow';
import { MAX_GATE_INPUTS, MIN_GATE_INPUTS, gateInputCount, getPorts, isGate, primaryOutput, signalKey } from '../engine';
import { useT } from '../i18n';
import { useSimStore } from '../sim/store';
import { useDiagramStore } from './store';

const field = 'w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100 outline-none focus:border-sky-500';
const labelCls = 'mb-1 block text-[11px] uppercase tracking-wide text-slate-500';

export function PropertiesPanel() {
  const t = useT();
  const selected = useDiagramStore(useShallow((s) => s.nodes.filter((n) => n.selected)));
  const updateParams = useDiagramStore((s) => s.updateParams);
  const removeBlock = useDiagramStore((s) => s.removeBlock);
  const node = selected.length === 1 ? selected[0] : undefined;
  const value = useSimStore((s) => (node ? (s.runtime.signals[signalKey(node.id, primaryOutput(node.data.blockType))] ?? false) : false));
  const layer = useSimStore((s) => (node ? s.program.layers.get(node.id) : undefined));

  if (!node) {
    return (
      <aside className="w-72 shrink-0 border-l border-slate-800 bg-slate-900/80 p-4 text-sm text-slate-500">
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider">{t('props.heading')}</h2>
        {selected.length > 1 ? t('props.multiSelected', { count: selected.length }) : t('props.noneSelected')}
      </aside>
    );
  }

  const { blockType: type, params } = node.data;
  const ports = getPorts({ type, params });

  return (
    <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-l border-slate-800 bg-slate-900/80 p-4 text-sm">
      <div>
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{t('props.heading')}</h2>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="font-mono text-lg font-bold text-slate-100">{t(`blocks.${type}.title`)}</span>
          <span className={`rounded px-1.5 font-mono text-xs ${value ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-400'}`}>{value ? '1' : '0'}</span>
        </div>
        <p className="mt-1 text-xs leading-snug text-slate-400">{t(`blocks.${type}.description`)}</p>
      </div>

      {(type === 'INPUT' || type === 'OUTPUT') && (
        <label>
          <span className={labelCls}>{t('props.tag')}</span>
          <input className={`${field} font-mono`} value={params.tag ?? ''} onChange={(e) => updateParams(node.id, { tag: e.target.value })} placeholder={t('props.tagPlaceholder')} spellCheck={false} />
        </label>
      )}

      {type === 'INPUT' && (
        <>
          <div>
            <span className={labelCls}>{t('props.inputType')}</span>
            <div className="grid grid-cols-2 gap-1">
              {(['button', 'switch'] as const).map((m) => (
                <button
                  key={m}
                  className={`rounded border px-2 py-1 text-xs ${params.mode === m || (!params.mode && m === 'button') ? 'border-sky-500 bg-sky-500/20 text-sky-200' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}
                  onClick={() => updateParams(node.id, { mode: m })}
                >
                  {t(`props.${m}`)}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={params.normallyClosed ?? false} onChange={(e) => updateParams(node.id, { normallyClosed: e.target.checked })} />
            {t('props.normallyClosed')}
          </label>
        </>
      )}

      {isGate(type) && (
        <label>
          <span className={labelCls}>{t('props.inputs', { count: gateInputCount(params) })}</span>
          <input type="range" className="w-full" min={MIN_GATE_INPUTS} max={MAX_GATE_INPUTS} value={gateInputCount(params)} onChange={(e) => updateParams(node.id, { inputs: Number(e.target.value) })} />
        </label>
      )}

      {(type === 'TON' || type === 'TOF') && (
        <label>
          <span className={labelCls}>{t('props.pt')}</span>
          <input type="number" min={0} step={100} className={`${field} font-mono`} value={params.pt ?? 0} onChange={(e) => updateParams(node.id, { pt: Math.max(0, Number(e.target.value) || 0) })} />
        </label>
      )}

      {type === 'CTU' && (
        <label>
          <span className={labelCls}>{t('props.pv')}</span>
          <input type="number" min={0} className={`${field} font-mono`} value={params.pv ?? 0} onChange={(e) => updateParams(node.id, { pv: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
        </label>
      )}

      <div className="rounded border border-slate-800 bg-slate-950/50 p-2 font-mono text-[11px] text-slate-400">
        <div>id: {node.id}</div>
        <div>
          {t('props.inputsList')}: {ports.inputs.map((p) => p.id).join(', ') || '—'}
        </div>
        <div>
          {t('props.outputsList')}: {ports.outputs.map((p) => p.id).join(', ') || '—'}
        </div>
        <div>
          {t('props.layer')}: {layer ?? '—'}
        </div>
      </div>

      <button className="mt-auto rounded border border-red-900 px-3 py-1.5 text-xs text-red-300 hover:bg-red-950" onClick={() => removeBlock(node.id)}>
        {t('props.delete')}
      </button>
    </aside>
  );
}
