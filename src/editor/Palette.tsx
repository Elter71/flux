/**
 * Block palette. Items are dragged onto the canvas with native HTML5 DnD
 * (the drop is handled in Canvas via React Flow's screenToFlowPosition).
 * Double-click adds the block in the middle of the view.
 */
import { BLOCK_META, type BlockGroup, type BlockMeta, type BlockType } from '../engine';
import { useT } from '../i18n';

export const DND_MIME = 'application/x-flux-block';

const groups = Object.values(BLOCK_META).reduce<Partial<Record<BlockGroup, BlockMeta[]>>>((acc, m) => {
  (acc[m.group] ??= []).push(m);
  return acc;
}, {});

/** Short glyph shown on a palette tile. */
const glyph = (m: BlockMeta): string => {
  if (m.type === 'INPUT') return '⏻';
  if (m.type === 'OUTPUT') return '◉';
  return m.symbol.length > 3 ? m.symbol.replace('_', '') : m.symbol;
};

export function Palette({ onAdd }: { onAdd: (type: BlockType) => void }) {
  const t = useT();
  return (
    <aside className="flex w-52 shrink-0 flex-col overflow-y-auto border-r border-slate-800 bg-slate-900/80 p-3">
      <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{t('palette.heading')}</h2>
      {(Object.entries(groups) as [BlockGroup, BlockMeta[]][]).map(([group, items]) => (
        <section key={group} className="mb-3">
          <h3 className="mb-1 text-[11px] text-slate-400">{t(`groups.${group}`)}</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {items.map((m) => (
              <div
                key={m.type}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DND_MIME, m.type);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDoubleClick={() => onAdd(m.type)}
                title={t('palette.itemTitle', { description: t(`blocks.${m.type}.description`) })}
                className="flex cursor-grab flex-col items-center rounded border border-slate-700 bg-slate-800 px-1 py-1.5 hover:border-sky-500 hover:bg-slate-700 active:cursor-grabbing"
              >
                <span className="font-mono text-sm font-bold leading-tight text-slate-100">{glyph(m)}</span>
                <span className="text-[10px] text-slate-400">{t(`blocks.${m.type}.title`)}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
      <p className="mt-auto text-[10px] leading-snug text-slate-500">{t('palette.hint')}</p>
    </aside>
  );
}
