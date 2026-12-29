import { useState } from 'react';
import {
  Box, ChevronDown, ChevronRight, Cone, Copy, CornerUpRight, Cylinder, Eye, EyeOff, Globe, GripVertical, Lamp, Lightbulb, PenTool, Pin, Plus,
  RectangleHorizontal, Sofa, Square, Torus, Trash2, Wine, type LucideIcon,
} from 'lucide-react';
import type { CustomObject, CustomPart, Id } from '../../types/model';
import { PRESETS, type PresetId } from '../model/partFactory';
import { addCopies, deleteSelected, duplicateSelected, patchPart, reorderPart, selectedParts } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';
import { IconButton } from './controls';

const ICONS: Record<PresetId, LucideIcon> = {
  box: Box, cylinder: Cylinder, cone: Cone, sphere: Globe, torus: Torus, lathe: Wine, leg: Pin, extrude: PenTool, cushion: Sofa, pillow: RectangleHorizontal,
  frame: Square, bracket: CornerUpRight, shade: Lamp, bulb: Lightbulb,
};

/** Left panel: every part of the object. Click selects, Ctrl/Shift adds, double-click renames, drag reorders. */
export function PartList({ object }: { object: CustomObject }) {
  const { selected, select } = useStudioStore();
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Id | null>(null);
  const [dragging, setDragging] = useState<Id | null>(null);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (group: string) => {
    const next = new Set(closed);
    if (!next.delete(group)) next.add(group);
    setClosed(next);
  };
  // a group sits where its first part is, with the rest right below
  const rows = object.parts.flatMap((p, i): (CustomPart | { group: string; parts: CustomPart[] })[] => {
    if (!p.group) return [p];
    if (object.parts.findIndex((x) => x.group === p.group) !== i) return [];
    const parts = object.parts.filter((x) => x.group === p.group);
    return [{ group: p.group, parts }, ...(closed.has(p.group) ? [] : parts)];
  });

  const click = (p: CustomPart, e: React.MouseEvent) => {
    if (e.shiftKey && selected.length) {
      const ids = rows.flatMap((r) => ('id' in r ? [r.id] : []));
      const [a, b] = [ids.indexOf(selected[selected.length - 1]), ids.indexOf(p.id)].sort((x, y) => x - y);
      select([...new Set([...selected, ...ids.slice(a, b + 1)])]);
    } else select([p.id], e.ctrlKey || e.metaKey);
  };
  const add = (id: string) => {
    const preset = PRESETS.find((p) => p.id === id)!;
    addCopies([[preset.make(preset.mat ?? selectedParts()[0]?.materialId ?? object.parts[0]?.materialId ?? 'mat.wood.oakveneer')]]);
    setAdding(false);
  };

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-neutral-200 dark:border-neutral-700">
      <div className="flex h-10 items-center gap-0.5 border-b border-neutral-200 px-3 dark:border-neutral-700">
        <span className="mr-auto text-xs font-semibold">Parts ({object.parts.length})</span>
        <IconButton label="Duplicate" testid="part-duplicate" disabled={!selected.length} onClick={duplicateSelected}><Copy size={14} /></IconButton>
        <IconButton label="Delete" testid="part-delete" disabled={!selected.length} onClick={deleteSelected}><Trash2 size={14} /></IconButton>
        <IconButton label="Add part" testid="part-add" active={adding} onClick={() => setAdding(!adding)}><Plus size={15} /></IconButton>
      </div>
      {(adding || !object.parts.length) && (
        <div className="grid grid-cols-2 gap-1 border-b border-neutral-200 p-2 dark:border-neutral-700">
          {PRESETS.map((p) => {
            const Icon = ICONS[p.id];
            return (
            <button
              key={p.id}
              type="button"
              data-testid={`add-${p.id}`}
              onClick={() => add(p.id)}
              className="flex items-center gap-1.5 rounded border border-neutral-200 px-2 py-1.5 text-left text-xs hover:border-sky-500 dark:border-neutral-700"
            >
              <Icon size={13} className="shrink-0 text-neutral-500 dark:text-neutral-400" />
              {p.label}
            </button>
            );
          })}
        </div>
      )}
      <ul data-testid="part-list" className="fp-scroll min-h-0 flex-1 overflow-y-auto py-1">
        {rows.map((p) => {
          if (!('id' in p)) {
            const all = p.parts.every((x) => selected.includes(x.id));
            return (
              <li
                key={`group ${p.group}`}
                data-testid="group-row"
                aria-selected={all}
                onClick={(e) => select(p.parts.map((x) => x.id), e.ctrlKey || e.metaKey || e.shiftKey)}
                className={`flex cursor-default items-center gap-1 px-2 py-1 text-xs font-medium ${all ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'hover:bg-neutral-200/60 dark:hover:bg-neutral-800'}`}
              >
                <button type="button" aria-label={closed.has(p.group) ? 'Open group' : 'Close group'} onClick={(e) => { e.stopPropagation(); toggle(p.group); }}>
                  {closed.has(p.group) ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                </button>
                <span className="min-w-0 flex-1 truncate">{p.group}</span>
                <span className="text-neutral-500 dark:text-neutral-400">{p.parts.length}</span>
              </li>
            );
          }
          const on = selected.includes(p.id);
          return (
            <li
              key={p.id}
              data-testid="part-row"
              aria-selected={on}
              draggable={renaming !== p.id}
              onDragStart={() => setDragging(p.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => dragging && reorderPart(dragging, p.id)}
              onDragEnd={() => setDragging(null)}
              onClick={(e) => click(p, e)}
              onDoubleClick={() => setRenaming(p.id)}
              className={`group flex cursor-default items-center gap-1 py-1 pr-2 text-xs ${p.group ? 'pl-5' : 'pl-2'} ${on ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'hover:bg-neutral-200/60 dark:hover:bg-neutral-800'} ${p.hidden ? 'opacity-50' : ''}`}
            >
              <GripVertical size={12} className="shrink-0 opacity-0 group-hover:opacity-40" />
              {renaming === p.id ? (
                <input
                  autoFocus
                  defaultValue={p.name}
                  data-testid="part-name"
                  onBlur={(e) => {
                    if (e.target.value.trim()) patchPart(p.id, { name: e.target.value.trim() });
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => (e.key === 'Enter' ? e.currentTarget.blur() : e.key === 'Escape' && setRenaming(null))}
                  className="min-w-0 flex-1 rounded border border-sky-500 bg-transparent px-1"
                />
              ) : (
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
              )}
              <button
                type="button"
                aria-label={p.hidden ? 'Show' : 'Hide'}
                data-testid="part-visibility"
                onClick={(e) => {
                  e.stopPropagation();
                  patchPart(p.id, { hidden: !p.hidden });
                }}
                className={`rounded p-0.5 ${p.hidden ? '' : 'opacity-0 group-hover:opacity-60'}`}
              >
                {p.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
