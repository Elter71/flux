/** Gallery of example diagrams. Picking one loads it into the editor. */
import { Link, useNavigate } from '@tanstack/react-router';
import { useDiagramStore } from '../editor/store';
import { EXAMPLES, type ExampleEntry } from '../examples';
import { useT } from '../i18n';
import { useSimStore } from '../sim/store';

export function ExamplesPage() {
  const t = useT();
  const navigate = useNavigate();
  const nodes = useDiagramStore((s) => s.nodes.length);

  const open = (ex: ExampleEntry) => {
    if (nodes > 0 && !confirm(t('examples.replaceConfirm'))) return;
    useSimStore.getState().reset();
    // Name the loaded diagram in the current UI language.
    useDiagramStore.getState().loadDiagram({ ...ex.create(), name: t(`examples.${ex.id}.title`) });
    void navigate({ to: '/' });
  };

  return (
    <div className="mx-auto max-w-4xl p-8">
      <div className="mb-6 flex items-center gap-3">
        <img src="/icon.svg" alt="" className="h-8 w-8" />
        <h1 className="text-xl font-semibold text-slate-100">{t('examples.heading')}</h1>
        <Link to="/" className="ml-auto text-sm text-sky-400 hover:underline">
          {t('examples.back')}
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {EXAMPLES.map((ex) => {
          const d = ex.create();
          const tags = d.blocks.filter((b) => b.params.tag).map((b) => b.params.tag).join(', ');
          return (
            <button key={ex.id} onClick={() => open(ex)} className="rounded-lg border border-slate-800 bg-slate-900 p-4 text-left transition-colors hover:border-sky-600">
              <h2 className="font-medium text-slate-100">{t(`examples.${ex.id}.title`)}</h2>
              <p className="mt-1 text-sm text-slate-400">{t(`examples.${ex.id}.description`)}</p>
              <p className="mt-3 font-mono text-[11px] text-slate-500">{t('examples.stats', { blocks: d.blocks.length, connections: d.connections.length, tags })}</p>
            </button>
          );
        })}
        <button
          onClick={() => {
            if (nodes > 0 && !confirm(t('examples.clearConfirm'))) return;
            useSimStore.getState().reset();
            useDiagramStore.getState().clear();
            void navigate({ to: '/' });
          }}
          className="rounded-lg border border-dashed border-slate-700 p-4 text-left text-slate-400 hover:border-slate-500"
        >
          <h2 className="font-medium">{t('examples.empty')}</h2>
          <p className="mt-1 text-sm">{t('examples.emptyDescription')}</p>
        </button>
      </div>
    </div>
  );
}
