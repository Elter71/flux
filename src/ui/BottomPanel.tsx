/** Bottom panel: tag table, truth table and diagnostics. */
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ioAddress, primaryOutput, signalKey, truthTable, MAX_TRUTH_INPUTS } from '../engine';
import { useDiagramStore } from '../editor/store';
import { useT } from '../i18n';
import { useSimStore } from '../sim/store';

type Tab = 'tags' | 'truth' | 'diag';

export function BottomPanel() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('tags');
  const [open, setOpen] = useState(true);
  const errorCount = useSimStore((s) => s.program.errors.length);

  const tabBtn = (t: Tab, label: string) => (
    <button
      className={`border-b-2 px-3 py-1.5 text-xs ${tab === t && open ? 'border-sky-500 text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
      onClick={() => {
        setTab(t);
        setOpen(true);
      }}
    >
      {label}
    </button>
  );

  return (
    <section className={`flex shrink-0 flex-col border-t border-slate-800 bg-slate-900 ${open ? 'h-60' : ''}`}>
      <div className="flex items-center border-b border-slate-800 px-2">
        {tabBtn('tags', t('bottom.tags'))}
        {tabBtn('truth', t('bottom.truthTable'))}
        {tabBtn('diag', `${t('bottom.diagnostics')}${errorCount ? ` (${errorCount})` : ''}`)}
        <button className="ml-auto px-2 text-xs text-slate-500 hover:text-slate-200" onClick={() => setOpen(!open)} title={open ? t('bottom.collapse') : t('bottom.expand')}>
          {open ? '▾' : '▴'}
        </button>
      </div>
      {open && (
        <div className="min-h-0 flex-1 overflow-auto">
          {tab === 'tags' && <TagTable />}
          {tab === 'truth' && <TruthTablePanel />}
          {tab === 'diag' && <Diagnostics />}
        </div>
      )}
    </section>
  );
}

const th = 'sticky top-0 bg-slate-900 px-3 py-1.5 text-left text-[11px] font-medium uppercase tracking-wide text-slate-500';
const td = 'px-3 py-1 font-mono text-xs';

const Bit = ({ v }: { v: boolean }) => (
  <span className={`inline-block min-w-6 rounded px-1.5 text-center font-mono text-xs font-bold ${v ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500'}`}>{v ? 1 : 0}</span>
);

function TagTable() {
  const t = useT();
  const nodes = useDiagramStore((s) => s.nodes);
  const blocks = useMemo(() => nodes.map((n) => ({ id: n.id, type: n.data.blockType, params: n.data.params })), [nodes]);
  const select = useDiagramStore((s) => s.select);
  const { signals, states, inputs, setInput } = useSimStore(useShallow((s) => ({ signals: s.runtime.signals, states: s.runtime.blocks, inputs: s.inputs, setInput: s.setInput })));

  let iIdx = 0;
  let qIdx = 0;
  const rows = blocks.map((b) => {
    const value = signals[signalKey(b.id, primaryOutput(b.type))] ?? false;
    const st = states[b.id] ?? {};
    let name = `${b.type}`;
    let kind = t(`blocks.${b.type}.title`);
    let address = '';
    let extra = '';
    if (b.type === 'INPUT') {
      name = b.params.tag ?? b.id;
      kind = `BOOL · ${b.params.mode === 'switch' ? t('tags.switch') : t('tags.button')}${b.params.normallyClosed ? ' NC' : ''}`;
      address = ioAddress('I', iIdx++);
    } else if (b.type === 'OUTPUT') {
      name = b.params.tag ?? b.id;
      kind = `BOOL · ${t('tags.output')}`;
      address = ioAddress('Q', qIdx++);
    } else if (b.type === 'TON' || b.type === 'TOF') extra = `ET ${st.et ?? 0} / PT ${b.params.pt ?? 0} ms`;
    else if (b.type === 'CTU') extra = `CV ${st.cv ?? 0} / PV ${b.params.pv ?? 0}`;
    return { ...b, name, kind, address, value, extra, order: b.type === 'INPUT' ? 0 : b.type === 'OUTPUT' ? 1 : 2 };
  });
  rows.sort((a, b) => a.order - b.order);

  if (!rows.length) return <p className="p-4 text-xs text-slate-500">{t('tags.empty')}</p>;

  return (
    <table className="w-full border-collapse">
      <thead>
        <tr>
          <th className={th}>{t('tags.name')}</th>
          <th className={th}>{t('tags.type')}</th>
          <th className={th}>{t('tags.address')}</th>
          <th className={th}>{t('tags.value')}</th>
          <th className={th}>{t('tags.state')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="cursor-pointer border-t border-slate-800/70 hover:bg-slate-800/50" onClick={() => select([r.id])}>
            <td className={`${td} ${r.order < 2 ? 'text-sky-300' : 'text-slate-300'}`}>{r.name}</td>
            <td className={`${td} text-slate-400`}>{r.kind}</td>
            <td className={`${td} text-slate-500`}>{r.address}</td>
            <td className={td}>
              <Bit v={r.value} />
            </td>
            <td className={`${td} text-slate-400`}>
              {r.type === 'INPUT' ? (
                <button
                  className={`rounded px-2 py-0.5 text-[11px] ${inputs[r.id] ? 'bg-sky-600 text-white' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setInput(r.id, !inputs[r.id]);
                  }}
                  title={t('tags.toggleTitle')}
                >
                  {inputs[r.id] ? t('tags.pressed') : t('tags.released')}
                </button>
              ) : (
                r.extra
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TruthTablePanel() {
  const t = useT();
  const program = useSimStore((s) => s.program);
  const signals = useSimStore((s) => s.runtime.signals);
  const table = useMemo(() => truthTable(program), [program]);

  if (!program.ok) return <p className="p-4 text-xs text-red-300">{t('truth.fixErrors')}</p>;
  if (table.truncated) return <p className="p-4 text-xs text-slate-400">{t('truth.tooMany', { count: table.inputs.length, max: MAX_TRUTH_INPUTS })}</p>;

  // Highlight the row matching the current logical input values.
  const currentRow = table.inputs.reduce((acc, c) => (acc << 1) | (signals[signalKey(c.id, 'Q')] ? 1 : 0), 0);

  return (
    <div className="p-3">
      {table.outputs.length === 0 ? (
        <p className="text-xs text-slate-500">{t('truth.noOutputs')}</p>
      ) : (
        <table className="border-collapse">
          <thead>
            <tr>
              {table.inputs.map((c) => (
                <th key={c.id} className={`${th} text-sky-400`}>{c.tag}</th>
              ))}
              <th className="w-4 border-l border-slate-700" />
              {table.outputs.map((c) => (
                <th key={c.id} className={`${th} text-emerald-400`}>{c.tag}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i} className={i === currentRow ? 'bg-sky-500/10 outline outline-1 outline-sky-500/40' : ''}>
                {r.inputs.map((v, j) => (
                  <td key={j} className={`${td} text-center`}><Bit v={v} /></td>
                ))}
                <td className="border-l border-slate-700" />
                {r.outputs.map((v, j) => (
                  <td key={j} className={`${td} text-center`}><Bit v={v} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {table.sequential.length > 0 && (
        <p className="mt-2 text-[11px] text-slate-500">
          {t('truth.skipped', { list: table.sequential.map((c) => c.tag).join(', ') })}
        </p>
      )}
    </div>
  );
}

function Diagnostics() {
  const t = useT();
  const errors = useSimStore((s) => s.program.errors);
  const select = useDiagramStore((s) => s.select);
  if (!errors.length) return <p className="p-4 text-xs text-emerald-400">{t('diag.ok')}</p>;
  return (
    <ul className="divide-y divide-slate-800">
      {errors.map((e, i) => (
        <li key={i} className="flex cursor-pointer items-start gap-2 px-4 py-2 text-xs hover:bg-slate-800/50" onClick={() => select(e.blockIds)}>
          <span className={e.kind === 'combinational-loop' ? 'text-red-400' : 'text-amber-400'}>{e.kind === 'combinational-loop' ? '✖' : '⚠'}</span>
          <span className="text-slate-300">{t(`diag.${e.kind}`, e.params)}</span>
          {e.blockIds.length > 0 && <span className="ml-auto font-mono text-slate-500">{e.blockIds.join(', ')}</span>}
        </li>
      ))}
    </ul>
  );
}
