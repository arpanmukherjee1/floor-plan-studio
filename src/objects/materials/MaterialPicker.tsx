import { useMemo, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { BUILTIN_MATERIALS, findMaterial } from '../../catalog/materials';
import { useProjectStore } from '../../state/projectStore';
import type { Id, MaterialCategory } from '../../types/model';
import { TextButton } from '../panels/controls';
import { createMaterial, isBuiltin } from './materialActions';
import { MaterialEditor } from './MaterialEditor';
import { MaterialSwatch } from './MaterialSwatch';

type Tab = MaterialCategory | 'custom';
const TABS: { id: Tab; label: string }[] = [
  { id: 'wood', label: 'Wood' }, { id: 'fabric', label: 'Fabric' }, { id: 'metal', label: 'Metal' }, { id: 'stone', label: 'Stone' }, { id: 'tile', label: 'Tile' },
  { id: 'paint', label: 'Paint' }, { id: 'glass', label: 'Glass' }, { id: 'other', label: 'Ceramic' }, { id: 'plant', label: 'Plant' }, { id: 'custom', label: 'Yours' },
];

/** Swatches by family, plus create and edit. `value` is '' when several materials are in use. */
export function MaterialPicker({ value, onChange }: { value: Id | ''; onChange: (id: Id) => void }) {
  const materials = useProjectStore((s) => s.doc.materials);
  const current = findMaterial(materials, value || undefined);
  const [tab, setTab] = useState<Tab | null>(null);
  const [editing, setEditing] = useState(false);
  const shown: Tab = tab ?? (current ? (isBuiltin(current.id) ? current.category ?? 'other' : 'custom') : 'wood');
  const list = useMemo(() => {
    const own = materials.filter((m) => !isBuiltin(m.id));
    return shown === 'custom' ? own : BUILTIN_MATERIALS.filter((m) => (m.category ?? 'other') === shown);
  }, [materials, shown]);

  return (
    <div data-testid="material-picker">
      <div className="mb-2 flex items-center gap-1.5">
        <span className="mr-auto truncate text-xs text-neutral-500 dark:text-neutral-400">{current?.name ?? 'Mixed'}</span>
        <TextButton
          testid="material-new"
          onClick={() => {
            onChange(createMaterial());
            setTab('custom');
            setEditing(true);
          }}
        >
          <Plus size={13} /> New
        </TextButton>
        <TextButton testid="material-edit" disabled={!current} primary={editing} onClick={() => setEditing(!editing)}><Pencil size={13} /> Edit</TextButton>
      </div>
      {editing && current ? (
        <MaterialEditor
          materialId={current.id}
          onChange={(id) => {
            onChange(id);
            setTab('custom');
          }}
        />
      ) : (
        <>
          <div className="mb-2 flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                data-testid={`material-tab-${t.id}`}
                aria-pressed={shown === t.id}
                onClick={() => setTab(t.id)}
                className={`rounded-full px-2 py-0.5 text-[11px] ${shown === t.id ? 'bg-sky-500 text-white' : 'bg-neutral-200/70 hover:bg-neutral-300 dark:bg-neutral-700/70 dark:hover:bg-neutral-600'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {list.map((m) => (
              <button
                key={m.id}
                type="button"
                data-testid={`swatch-${m.id}`}
                title={m.name}
                aria-pressed={m.id === value}
                onClick={() => onChange(m.id)}
                className={`flex flex-col items-center rounded-md p-1 ${m.id === value ? 'bg-sky-500/15 ring-1 ring-sky-500' : 'hover:bg-neutral-200 dark:hover:bg-neutral-700'}`}
              >
                <MaterialSwatch def={m} className="h-12 w-12" />
                <span className="w-full truncate text-center text-[10px] text-neutral-500 dark:text-neutral-400">{m.name}</span>
              </button>
            ))}
            {!list.length && <p className="col-span-4 text-xs text-neutral-500">No materials of your own yet.</p>}
          </div>
        </>
      )}
    </div>
  );
}
