/** Top bar: run controls, cycle time, animation speed, slow motion, file operations. */
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { DiagramParseError, parseDiagram, serializeDiagram } from '../engine';
import { useDiagramStore } from '../editor/store';
import { LANGUAGES, useLangStore, useT, type MessageKey } from '../i18n';
import { CYCLE_MAX, CYCLE_MIN, useSimStore, type SimStatus } from '../sim/store';
import { ExportStDialog } from './ExportStDialog';
import { downloadText, openTextFile, safeFilename } from './files';

const STATUS: Record<SimStatus, { label: MessageKey; cls: string }> = {
  stop: { label: 'status.stop', cls: 'bg-red-500/15 text-red-300 ring-red-500/40' },
  run: { label: 'status.run', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40' },
  pause: { label: 'status.pause', cls: 'bg-amber-500/15 text-amber-300 ring-amber-500/40' },
};

/** Curved arrow icon; mirrored for redo. */
const ArrowIcon = ({ flip }: { flip?: boolean }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={flip ? { transform: 'scaleX(-1)' } : undefined} aria-hidden>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);

const btn = 'inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40';

export function Toolbar() {
  const t = useT();
  const lang = useLangStore((s) => s.lang);
  const setLang = useLangStore((s) => s.setLang);
  const sim = useSimStore();
  const name = useDiagramStore((s) => s.name);
  const setName = useDiagramStore((s) => s.setName);
  const undo = useDiagramStore((s) => s.undo);
  const redo = useDiagramStore((s) => s.redo);
  const canUndo = useDiagramStore((s) => s.history.past.length > 0);
  const canRedo = useDiagramStore((s) => s.history.future.length > 0);
  const [showExport, setShowExport] = useState(false);
  const status = STATUS[sim.status];

  const save = () => {
    const d = useDiagramStore.getState().diagram();
    downloadText(`${safeFilename(d.name)}.flux.json`, serializeDiagram(d));
  };

  const load = async () => {
    const text = await openTextFile('.json,application/json');
    if (text === null) return;
    try {
      const d = parseDiagram(JSON.parse(text));
      sim.reset();
      useDiagramStore.getState().loadDiagram(d);
    } catch (e) {
      alert(e instanceof DiagramParseError ? e.message : t('toolbar.loadFailed'));
    }
  };

  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-800 bg-slate-900 px-3 py-2">
      <div className="flex items-center gap-2">
        <img src="/icon.svg" alt="" className="h-6 w-6" />
        <span className="font-semibold text-slate-200">Flux PLC</span>
        <input className="w-44 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm text-slate-300 hover:border-slate-700 focus:border-sky-500 focus:outline-none" value={name} onChange={(e) => setName(e.target.value)} title={t('app.diagramName')} />
      </div>

      {/* Run controls */}
      <div className="flex items-center gap-1">
        <span className={`mr-1 rounded px-2 py-0.5 font-mono text-[11px] font-bold ring-1 ${status.cls}`}>{t(status.label)}</span>
        <button className={`${btn} bg-emerald-600 text-white hover:bg-emerald-500`} onClick={sim.start} disabled={sim.status === 'run' || !sim.program.ok} title={t('toolbar.startTitle')}>
          ▶ {t('toolbar.start')}
        </button>
        <button className={`${btn} bg-slate-700 text-slate-100 hover:bg-slate-600`} onClick={sim.pause} disabled={sim.status !== 'run'} title={t('toolbar.pause')}>
          ❚❚ {t('toolbar.pause')}
        </button>
        <button className={`${btn} bg-slate-700 text-slate-100 hover:bg-slate-600`} onClick={sim.step} disabled={!sim.program.ok} title={t('toolbar.stepTitle')}>
          ⏭ {t('toolbar.step')}
        </button>
        <button className={`${btn} bg-slate-700 text-slate-100 hover:bg-slate-600`} onClick={sim.reset} title={t('toolbar.resetTitle')}>
          ⟲ {t('toolbar.reset')}
        </button>
        <span className="ml-2 font-mono text-[11px] text-slate-500" title={t('toolbar.cycleInfo')}>
          #{sim.runtime.cycle} · {(sim.runtime.timeMs / 1000).toFixed(1)} s
        </span>
      </div>

      {/* Timing */}
      <label className="flex items-center gap-2 text-xs text-slate-400" title={t('toolbar.cycleTitle')}>
        {t('toolbar.cycle')}
        <input type="range" min={CYCLE_MIN} max={CYCLE_MAX} step={10} value={sim.cycleMs} onChange={(e) => sim.setCycleMs(Number(e.target.value))} className="w-20" />
        <span className="w-14 font-mono text-slate-200">{sim.cycleMs} ms</span>
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-400" title={t('toolbar.animationTitle')}>
        {t('toolbar.animation')}
        <input type="range" min={0.1} max={3} step={0.1} value={sim.animSpeed} onChange={(e) => sim.setAnimSpeed(Number(e.target.value))} className="w-20" />
        <span className="w-9 font-mono text-slate-200">{sim.animSpeed.toFixed(1)}×</span>
      </label>
      <label className="flex items-center gap-1.5 text-xs text-slate-300" title={t('toolbar.slowMotionTitle')}>
        <input type="checkbox" checked={sim.slowMotion} onChange={(e) => sim.setSlowMotion(e.target.checked)} />
        {t('toolbar.slowMotion')}
      </label>

      {/* Files */}
      <div className="ml-auto flex items-center gap-1">
        <button className={`${btn} text-slate-200 hover:bg-slate-800`} onClick={undo} disabled={!canUndo} title={t('toolbar.undoTitle')} aria-label={t('toolbar.undo')}>
          <ArrowIcon />
        </button>
        <button className={`${btn} mr-2 text-slate-200 hover:bg-slate-800`} onClick={redo} disabled={!canRedo} title={t('toolbar.redoTitle')} aria-label={t('toolbar.redo')}>
          <ArrowIcon flip />
        </button>
        <Link to="/examples" className={`${btn} text-slate-300 hover:bg-slate-800`}>
          {t('toolbar.examples')}
        </Link>
        <button className={`${btn} text-slate-300 hover:bg-slate-800`} onClick={load}>
          {t('toolbar.open')}
        </button>
        <button className={`${btn} text-slate-300 hover:bg-slate-800`} onClick={save}>
          {t('toolbar.save')}
        </button>
        <button className={`${btn} bg-sky-700 text-white hover:bg-sky-600`} onClick={() => setShowExport(true)}>
          {t('toolbar.exportSt')}
        </button>
        <select
          className="ml-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-300 focus:border-sky-500 focus:outline-none"
          value={lang}
          onChange={(e) => setLang(e.target.value as typeof lang)}
          title={t('app.language')}
          aria-label={t('app.language')}
        >
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
      {showExport && <ExportStDialog onClose={() => setShowExport(false)} />}
    </header>
  );
}
