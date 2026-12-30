// Storey switcher of the header: go to a storey, add one on top, rename, set the ceiling height, delete.
import { useEffect, useState } from 'react';
import { Check, ChevronDown, Copy, Layers, Plus, Trash2 } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { Floor } from '../../types/model';
import { LengthField } from '../panels/properties/LengthField';
import { IconButton, TextField } from '../ui';

export function StoreyMenu() {
  const floors = useProjectStore((s) => s.doc.building.floors);
  const activeId = useViewStore((s) => s.activeFloorId);
  const active = floors.find((f) => f.id === activeId) ?? floors[0];
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const { addFloor, removeFloor, renameFloor, updateFloor } = useProjectStore.getState();
  const { setActiveFloor } = useViewStore.getState();
  const row = 'flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-hover';
  const add = (likeBelow: boolean) => setActiveFloor(addFloor({ likeBelow }));
  const remove = (floor: Floor) => {
    const i = floors.indexOf(floor);
    setActiveFloor((floors[i - 1] ?? floors[i + 1]).id);
    removeFloor(floor.id);
  };

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="storey-menu"
        aria-label={`Storey: ${active.name}`}
        aria-expanded={open}
        title="Storeys"
        onClick={() => setOpen(!open)}
        className="flex h-8 items-center gap-1.5 rounded-md px-2 hover:bg-hover"
      >
        <Layers size={16} className="text-muted" />
        <span className="hidden max-w-32 truncate sm:inline">{active.name}</span>
        <ChevronDown size={13} className="text-muted max-sm:hidden" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div data-testid="storey-list" className="absolute right-0 top-10 z-50 w-72 rounded-lg border border-line bg-panel p-1 shadow-xl max-sm:fixed max-sm:inset-x-2 max-sm:top-12 max-sm:w-auto">
            {[...floors].reverse().map((f) => (
              <button key={f.id} type="button" data-testid={`storey-${f.index}`} aria-pressed={f === active} onClick={() => setActiveFloor(f.id)} className={`${row} ${f === active ? 'font-medium text-accent-ink' : ''}`}>
                <Check size={15} className={f === active ? '' : 'invisible'} />
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
              </button>
            ))}
            <div className="my-1 h-px bg-line" />
            <button type="button" data-testid="add-floor-btn" onClick={() => add(true)} className={row}>
              <Copy size={15} className="text-muted" /> Add storey with the same outer walls
            </button>
            <button type="button" data-testid="add-empty-floor" onClick={() => add(false)} className={row}>
              <Plus size={15} className="text-muted" /> Add empty storey
            </button>
            <div className="my-1 h-px bg-line" />
            <div key={active.id} className="flex flex-col gap-1.5 px-2.5 py-1.5">
              <TextField label="Name" testid="storey-name" value={active.name} onChange={(name) => renameFloor(active.id, name)} />
              <div className="flex items-end justify-between gap-2">
                <div className="flex-1">
                  <LengthField label="Ceiling height" testid="storey-height" value={active.height} min={2} max={20} onChange={(height) => updateFloor(active.id, { height })} />
                </div>
                {floors.length > 1 && (
                  <IconButton label={`Delete ${active.name}`} data-testid="storey-delete" className="hover:!text-red-600" onClick={() => remove(active)}>
                    <Trash2 size={15} />
                  </IconButton>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
