// Styles tab: restyle one room or the whole floor with a ready-made material palette.
import { useState } from 'react';
import { Check } from 'lucide-react';
import { findMaterial } from '../../catalog/materials';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { Id } from '../../types/model';
import { swatchStyle } from '../materials/Swatch';
import { applyStyle } from './applyStyle';
import { DESIGN_STYLES, type DesignStyle } from './designStyles';

export function StylesPanel() {
  const doc = useProjectStore((s) => s.doc);
  const floor = getFloor(doc, useViewStore((s) => s.activeFloorId));
  const selectedRoom = useSelectionStore((s) => (s.selection.length === 1 && s.selection[0].type === 'room' ? s.selection[0].id : null));
  const [scope, setScope] = useState<Id | 'all'>(selectedRoom ?? 'all');
  const [applied, setApplied] = useState<string | null>(null);
  const [lastRoom, setLastRoom] = useState(selectedRoom);
  if (selectedRoom !== lastRoom) {
    setLastRoom(selectedRoom); // follow the selection, but let the menu override it
    if (selectedRoom) setScope(selectedRoom);
  }
  if (!floor) return null;
  const room = floor.rooms.find((r) => r.id === scope);

  return (
    <div data-testid="styles-panel" className="flex min-h-0 flex-1 flex-col">
      <label className="flex items-center justify-between gap-3 px-4 py-3">
        <span className="text-muted">Apply to</span>
        <select
          data-testid="style-scope"
          value={room ? scope : 'all'}
          onChange={(e) => {
            setScope(e.target.value);
            setApplied(null);
          }}
          className="h-8 w-44 rounded-md bg-field px-2 outline-none"
        >
          <option value="all">Whole {floor.name.toLowerCase()}</option>
          {floor.rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <div className="fp-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
        {DESIGN_STYLES.map((s) => (
          <button
            key={s.id}
            type="button"
            data-testid={`style-${s.id}`}
            onClick={() => {
              applyStyle(s, floor, room);
              setApplied(s.id);
            }}
            className={`shrink-0 overflow-hidden rounded-lg border text-left transition-shadow hover:shadow-md ${applied === s.id ? 'border-accent' : 'border-line'}`}
          >
            <Palette style={s} />
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="font-medium">{s.name}</div>
                <div className="truncate text-xs text-muted">{s.tagline}</div>
              </div>
              {applied === s.id && <Check size={16} className="shrink-0 text-accent-ink" />}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A small room elevation built from the style's real materials: wall, floor, sofa, timber and metal. */
function Palette({ style }: { style: DesignStyle }) {
  const materials = useProjectStore((s) => s.doc.materials);
  const look = (id?: Id, size = 'cover') => ({ ...swatchStyle(findMaterial(materials, id)), backgroundSize: size });
  const f = style.furniture;
  return (
    <div className="relative h-24 overflow-hidden" style={look(style.wall, '96px')}>
      <div className="absolute inset-x-0 bottom-0 h-8 shadow-[inset_0_6px_8px_-6px_rgba(0,0,0,.35)]" style={look(style.floor, '110px')} />
      <div className="absolute bottom-4 left-5 h-6 w-28 rounded-md shadow-md" style={look(f.fabric?.[0], '90px')} />
      <div className="absolute bottom-9 left-7 h-5 w-24 rounded-t-md" style={look(f.fabric?.[0], '90px')} />
      <div className="absolute bottom-9 left-9 size-4 rounded-sm shadow-sm" style={look(f.fabric?.at(-1), '30px')} />
      <div className="absolute bottom-4 right-6 h-9 w-14 rounded-sm shadow-md" style={look(f.wood?.[0], '70px')} />
      <div className="absolute bottom-[52px] right-9 h-5 w-2 rounded-t-full shadow" style={look(f.metal?.[0])} />
      <div className="absolute right-0 top-0 h-full w-3" style={look(style.joinery, '60px')} />
    </div>
  );
}
