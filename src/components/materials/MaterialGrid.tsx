// Searchable swatch grid grouped by category. Used by the Materials tab and by every material field.
import { useMemo, useState } from 'react';
import type { Id, MaterialCategory, MaterialDef } from '../../types/model';
import { useEditStore } from '../../render3d/edit/editStore';
import { SearchInput } from '../ui';
import { Swatch } from './Swatch';

const GROUPS: { key: MaterialCategory; label: string }[] = [
  { key: 'paint', label: 'Paint' },
  { key: 'wood', label: 'Wood' },
  { key: 'tile', label: 'Tile' },
  { key: 'stone', label: 'Stone, brick and concrete' },
  { key: 'fabric', label: 'Fabric and leather' },
  { key: 'metal', label: 'Metal' },
  { key: 'glass', label: 'Glass and water' },
  { key: 'plant', label: 'Greenery' },
  { key: 'other', label: 'Lacquer and ceramic' },
];

export function MaterialGrid({
  materials,
  value,
  onPick,
  testPrefix = 'material',
}: {
  materials: MaterialDef[];
  value?: Id;
  onPick: (id: Id) => void;
  testPrefix?: string;
}) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MaterialCategory | 'all'>('all');
  const q = query.trim().toLowerCase();

  const groups = useMemo(
    () =>
      GROUPS.map((g) => ({ ...g, items: materials.filter((m) => (m.category ?? 'other') === g.key) })).filter((g) => g.items.length),
    [materials],
  );
  const shown = groups
    .filter((g) => q || group === 'all' || g.key === group)
    .map((g) => ({ ...g, items: q ? g.items.filter((m) => `${m.name} ${g.label}`.toLowerCase().includes(q)) : g.items }))
    .filter((g) => g.items.length);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-2 px-4 pb-3">
        <SearchInput testid={`${testPrefix}-search`} value={query} onChange={setQuery} placeholder="Search materials" />
        <select
          aria-label="Material type"
          value={group}
          onChange={(e) => setGroup(e.target.value as MaterialCategory | 'all')}
          className="h-8 w-28 shrink-0 rounded-md bg-field px-2 outline-none"
        >
          <option value="all">All types</option>
          {groups.map((g) => (
            <option key={g.key} value={g.key}>
              {g.label}
            </option>
          ))}
        </select>
      </div>
      <div className="fp-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {shown.map((g) => (
          <div key={g.key} className="mb-4">
            <h4 className="mb-1.5 text-xs font-medium text-muted">{g.label}</h4>
            <div className="grid grid-cols-4 items-start gap-x-2 gap-y-2.5">
              {g.items.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  draggable
                  data-testid={`${testPrefix}-${m.id}`}
                  title={m.name}
                  aria-pressed={value === m.id}
                  onClick={() => onPick(m.id)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', m.name);
                    e.dataTransfer.effectAllowed = 'copy';
                    useEditStore.getState().setDragMaterial(m.id);
                  }}
                  onDragEnd={() => useEditStore.getState().setDragMaterial(null)}
                  className="group min-w-0 text-left"
                >
                  <Swatch
                    material={m}
                    className={`aspect-square w-full transition-shadow ${
                      value === m.id ? 'outline-2 outline-offset-2 outline-accent' : 'group-hover:shadow-md'
                    }`}
                  />
                  <span className="mt-1 line-clamp-2 text-2xs leading-tight text-muted group-hover:text-ink">{m.name}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        {shown.length === 0 && <p className="py-6 text-center text-muted">No materials match “{query}”.</p>}
      </div>
    </div>
  );
}
