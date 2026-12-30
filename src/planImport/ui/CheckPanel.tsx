import { useEffect, useState } from 'react';
import { Check, Ruler, Sparkles, TriangleAlert } from 'lucide-react';
import { useConnection } from '../../assistant/connection';
import { Button } from '../../components/ui';
import { formatArea, formatLength } from '../../geometry/units';
import type { Selection } from '../../scan/review/PlanEditor';
import { draftRooms, patchOpening, patchWall } from '../../scan/review/draftOps';
import { SelectionFields } from '../../scan/review/SelectionFields';
import type { PlanDraft } from '../../scan/types';
import type { Units } from '../../types/model';
import { askClaude } from '../askClaude';
import { importEditing, TYPED, useImport } from '../importStore';
import { nameIn, renameRoom, type Sheet } from '../sheet';
import { ClaudeHint } from './ClaudeHint';
import { CreateBar, CreateOptionTicks, useCreateOptions } from './CreateBar';

interface Props {
  sheet: Sheet;
  units: Units;
  selection: Selection;
  onSelect: (s: Selection) => void;
  opacity: number;
  onOpacity: (v: number) => void;
  onRuler: () => void;
}

/** Right-hand side (below, on phones): scale, the selected thing, rooms, Claude, and "Create". */
export function CheckPanel({ sheet, units, selection, onSelect, opacity, onOpacity, onRuler }: Props) {
  const { draft, names } = sheet;
  const create = useCreateOptions();
  const rooms = draftRooms(draft).sort((a, b) => b.area - a.area);
  const kept = draft.openings.filter((o) => o.include);
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const unsure = [
    ...draft.walls.filter((w) => !w.include).map((w) => ({ type: 'wall' as const, id: w.id, label: 'Wall' })),
    ...draft.openings.filter((o) => !o.include).map((o) => ({ type: 'opening' as const, id: o.id, label: 'Door or window' })),
  ];
  return (
    <aside className="flex max-h-[50%] w-full shrink-0 flex-col border-t border-line bg-panel md:max-h-none md:w-[21rem] md:border-l md:border-t-0">
      <div className="fp-scroll min-h-0 flex-1 overflow-y-auto p-4">
        {selection ? (
          <div className="-mt-4">
            <SelectionFields key={selection.id} draft={draft} selection={selection} units={units} onSelect={onSelect} />
          </div>
        ) : (
          <p className="hidden text-[13px] text-muted md:block">Drag what sits wrong, tap it to change or delete it, and use the pencil to add walls.</p>
        )}

        <ScaleCard sheet={sheet} units={units} onRuler={onRuler} />

        <p data-testid="import-summary" className="mt-4 text-sm">
          <strong className="font-semibold">{count(rooms.length, 'room', 'rooms')}</strong>, {count(draft.walls.filter((w) => w.include).length, 'wall', 'walls')},{' '}
          {count(kept.filter((o) => o.kind !== 'window').length, 'door', 'doors')} and {count(kept.filter((o) => o.kind === 'window').length, 'window', 'windows')}
        </p>
        {rooms.length > 0 && (
          <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
            {rooms.map((r, i) => (
              <li key={i} className="flex items-center gap-2 px-3">
                <RoomName value={nameIn(names, r.boundary) ?? ''} onChange={(name) => useImport.getState().change((s) => ({ ...s, names: renameRoom(s.names, r.boundary, name) }))} />
                <span className="shrink-0 text-[13px] tabular-nums text-muted">{formatArea(r.area, units)}</span>
              </li>
            ))}
          </ul>
        )}

        {unsure.length > 0 && (
          <ul data-testid="import-unsure" className="mt-3 space-y-1.5">
            {unsure.map((u) => (
              <li key={u.id} className="flex items-center gap-2 text-sm">
                <button type="button" onClick={() => onSelect({ type: u.type, id: u.id })} className="flex-1 py-1.5 text-left">
                  {u.label}, uncertain
                </button>
                <Button onClick={() => importEditing.edit((d) => include(d, u))}>Use it</Button>
              </li>
            ))}
          </ul>
        )}

        <Improve sheet={sheet} />

        <label className="mt-4 flex items-center gap-3 text-sm">
          Picture
          <input type="range" min={0} max={1} step={0.05} value={opacity} aria-label="Picture strength" onChange={(e) => onOpacity(Number(e.target.value))} className="flex-1 accent-(--accent)" />
        </label>
        <CreateOptionTicks {...create} />
      </div>
      <CreateBar {...create} />
    </aside>
  );
}

const include = (d: PlanDraft, { type, id }: { type: 'wall' | 'opening'; id: string }) => (type === 'wall' ? patchWall(d, id, { include: true }) : patchOpening(d, id, { include: true }));

function ScaleCard({ sheet, units, onRuler }: { sheet: Sheet; units: Units; onRuler: () => void }) {
  const { scale, draft } = sheet;
  const points = draft.walls.filter((w) => w.include).flatMap((w) => [w.start, w.end]);
  const span = (axis: 'x' | 'y') => (points.length ? Math.max(...points.map((p) => p[axis])) - Math.min(...points.map((p) => p[axis])) : 0);
  const tone = scale.trusted ? 'border-line' : 'border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/60';
  return (
    <section data-testid="import-scale" data-trusted={scale.trusted} className={`mt-3 rounded-lg border p-3 ${tone}`}>
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        {scale.trusted ? <Check size={16} className="text-emerald-600" /> : <TriangleAlert size={16} className="text-amber-600" />}
        {points.length ? `${formatLength(span('x'), units)} × ${formatLength(span('y'), units)}` : 'Size not known'}
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        {scale.reason}.{!scale.trusted && ' Check it: tap a length on the plan, or mark one you know.'}
      </p>
      <div className="mt-2.5 flex gap-2">
        <Button className="h-9 flex-1" data-testid="import-ruler" onClick={onRuler}>
          <Ruler size={15} /> Mark a length
        </Button>
        {!scale.trusted && (
          <Button className="h-9" data-testid="import-scale-ok" onClick={() => useImport.getState().change((s) => ({ ...s, scale: { ...s.scale, ...TYPED, reason: 'Confirmed by you' } }))}>
            It is right
          </Button>
        )}
      </div>
    </section>
  );
}

function RoomName({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const apply = () => text.trim() !== value && onChange(text);
  return (
    <input
      value={text}
      placeholder="Name this room"
      aria-label="Room name"
      data-testid="import-room"
      onChange={(e) => setText(e.target.value)}
      onBlur={apply}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className="h-10 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none placeholder:font-normal placeholder:text-muted"
    />
  );
}

function Improve({ sheet }: { sheet: Sheet }) {
  const connected = useConnection((s) => !!s.key);
  if (!connected) return <ClaudeHint className="mt-4" />;
  return (
    <section className="mt-4">
      {sheet.improved ? (
        <p data-testid="import-improved" className="flex gap-2 text-[13px] text-muted">
          <Sparkles size={15} className="mt-0.5 shrink-0 text-accent" /> {sheet.improved}
        </p>
      ) : (
        <Button className="h-10 w-full" data-testid="import-improve" onClick={() => void askClaude()}>
          <Sparkles size={16} className="text-accent" /> Improve with Claude
        </Button>
      )}
      {!sheet.improved && <p className="mt-1.5 text-[13px] text-muted">Sends this picture to Claude to read names, lengths and furniture.</p>}
    </section>
  );
}
