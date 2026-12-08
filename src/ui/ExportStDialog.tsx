/** Modal with the generated Structured Text, dialect switch, copy and download. */
import { useEffect, useMemo, useState } from 'react';
import { exportST, type StDialect } from '../engine';
import { useDiagramStore } from '../editor/store';
import { useT } from '../i18n';
import { downloadText, safeFilename } from './files';

export function ExportStDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [dialect, setDialect] = useState<StDialect>('tia');
  const [copied, setCopied] = useState(false);
  const diagram = useMemo(() => useDiagramStore.getState().diagram(), []);
  const code = useMemo(() => exportST(diagram, dialect), [diagram, dialect]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" onClick={onClose}>
      <div className="flex max-h-full w-full max-w-3xl flex-col rounded-lg border border-slate-700 bg-slate-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
          <h2 className="font-semibold text-slate-100">{t('exportDialog.title')}</h2>
          <div className="ml-4 flex rounded border border-slate-700 text-xs">
            {(['tia', 'iec'] as const).map((d) => (
              <button key={d} className={`px-2.5 py-1 ${dialect === d ? 'bg-sky-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`} onClick={() => setDialect(d)}>
                {t(`exportDialog.${d}`)}
              </button>
            ))}
          </div>
          <button className="ml-auto text-slate-400 hover:text-slate-100" onClick={onClose} aria-label={t('exportDialog.close')}>
            ✕
          </button>
        </div>
        <p className="px-4 pt-3 text-xs text-slate-400">
          {t(dialect === 'tia' ? 'exportDialog.tiaHint' : 'exportDialog.iecHint')}
        </p>
        <pre className="m-4 flex-1 overflow-auto rounded border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-200">{code}</pre>
        <div className="flex justify-end gap-2 border-t border-slate-800 px-4 py-3">
          <button className="rounded bg-slate-700 px-3 py-1.5 text-xs text-slate-100 hover:bg-slate-600" onClick={copy}>
            {copied ? t('exportDialog.copied') : t('exportDialog.copy')}
          </button>
          <button className="rounded bg-sky-700 px-3 py-1.5 text-xs text-white hover:bg-sky-600" onClick={() => downloadText(`${safeFilename(diagram.name)}.${dialect === 'tia' ? 'scl' : 'st'}`, code, 'text/plain')}>
            {t('exportDialog.download', { ext: dialect === 'tia' ? 'scl' : 'st' })}
          </button>
        </div>
      </div>
    </div>
  );
}
