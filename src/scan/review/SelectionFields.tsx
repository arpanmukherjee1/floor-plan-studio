import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DoorOpen, Grid2x2, RotateCw, Trash2 } from 'lucide-react';
import { formatLength, parseLength } from '../../geometry/units';
import type { OpeningKind, Units } from '../../types/model';
import { furnitureChoices } from '../convert/furnitureMatch';
import type { PlanDraft } from '../types';
import { PlainButton } from '../ui/buttons';
import { addOpening, patchItem, patchOpening, patchWall, removeFromDraft } from './draftOps';
import { useDraftEditing } from './editing';
import type { Selection } from './PlanEditor';

/** Exact values of the selected wall, opening or piece of furniture. */

const FIELD = 'mt-1 h-9 w-full rounded-md border border-neutral-300 bg-white px-2 text-sm dark:border-neutral-600 dark:bg-neutral-800';

interface Props {
  draft: PlanDraft;
  selection: NonNullable<Selection>;
  units: Units;
  onSelect: (s: Selection) => void;
}

export function SelectionFields({ draft, selection, units, onSelect }: Props) {
  const { edit } = useDraftEditing();
  const { id } = selection;
  const remove = (
    <PlainButton
      testid="draft-delete"
      className="mt-2 w-full text-red-700 dark:text-red-400"
      onClick={() => {
        edit((d) => removeFromDraft(d, selection));
        onSelect(null);
      }}
    >
      <Trash2 size={16} /> Delete
    </PlainButton>
  );

  if (selection.type === 'wall') {
    const wall = draft.walls.find((w) => w.id === id);
    if (!wall) return null;
    const add = (kind: 'door' | 'window') => {
      const result = addOpening(draft, id, kind);
      edit(() => result.draft);
      onSelect({ type: 'opening', id: result.id });
    };
    return (
      <Frame title="Wall">
        <Length label="Thickness" value={wall.thickness} units={units} onChange={(thickness) => edit((d) => patchWall(d, id, { thickness, measuredThickness: true }))} />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <PlainButton testid="add-door" onClick={() => add('door')}>
            <DoorOpen size={16} /> Add door
          </PlainButton>
          <PlainButton testid="add-window" onClick={() => add('window')}>
            <Grid2x2 size={16} /> Add window
          </PlainButton>
        </div>
        {remove}
      </Frame>
    );
  }

  if (selection.type === 'opening') {
    const o = draft.openings.find((x) => x.id === id);
    if (!o) return null;
    const set = (patch: Partial<typeof o>) => edit((d) => patchOpening(d, id, patch));
    return (
      <Frame title="Door or window">
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">
            Type
            <select value={o.kind} data-testid="opening-kind" onChange={(e) => set({ kind: e.target.value as OpeningKind, ...(e.target.value === 'window' ? {} : { sillHeight: 0 }) })} className={FIELD}>
              <option value="door">Door</option>
              <option value="window">Window</option>
              <option value="opening">Opening</option>
            </select>
          </label>
          <Length label="Width" value={o.width} units={units} onChange={(width) => set({ width })} />
          <Length label="Height" value={o.height} units={units} onChange={(height) => set({ height })} />
          {o.kind === 'window' && <Length label="Above floor" value={o.sillHeight} units={units} onChange={(sillHeight) => set({ sillHeight })} />}
        </div>
        {o.kind === 'door' && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <PlainButton testid="door-hinge" onClick={() => set({ flipHinge: !o.flipHinge })}>
              Other hinge
            </PlainButton>
            <PlainButton testid="door-facing" onClick={() => set({ flipFacing: !o.flipFacing })}>
              Other side
            </PlainButton>
          </div>
        )}
        {remove}
      </Frame>
    );
  }

  const item = draft.items.find((x) => x.id === id);
  if (!item) return null;
  return (
    <Frame title="Furniture">
      <label className="text-sm">
        What is it?
        <select value={item.catalogItemId} data-testid="item-kind" onChange={(e) => edit((d) => patchItem(d, id, { catalogItemId: e.target.value, confidence: 1, include: true }))} className={FIELD}>
          {furnitureChoices().map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <PlainButton
        testid="item-rotate"
        className="mt-3 w-full"
        onClick={() => edit((d) => patchItem(d, id, { rotation: item.rotation + Math.PI / 2 }))}
      >
        <RotateCw size={16} /> Turn a quarter
      </PlainButton>
      {remove}
    </Frame>
  );
}

function Frame({ title, children }: { title: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => box.current?.scrollIntoView({ block: 'nearest' }), []); // the panel is short on phones
  return (
    <section ref={box} data-testid="scan-selection" className="mt-4 rounded-lg border border-sky-300 bg-sky-50/60 p-3 dark:border-sky-800 dark:bg-sky-950/40">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** Text field for a length in the project's units; applied on Enter or when leaving the field. */
function Length({ label, value, units, onChange }: { label: string; value: number; units: Units; onChange: (v: number) => void }) {
  const shown = formatLength(value, units);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const apply = () => {
    const v = parseLength(text, units);
    if (v !== null && v >= 0 && v < 20 && text !== shown) onChange(v);
    else setText(shown);
  };
  return (
    <label className="text-sm">
      {label}
      <input value={text} onChange={(e) => setText(e.target.value)} onBlur={apply} onKeyDown={(e) => e.key === 'Enter' && apply()} className={`${FIELD} tabular-nums`} />
    </label>
  );
}
