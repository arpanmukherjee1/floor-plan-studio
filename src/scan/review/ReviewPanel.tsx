import { useState, type ReactNode } from 'react';
import { Download, Share2 } from 'lucide-react';
import { formatArea, formatLength } from '../../geometry/units';
import { dist } from '../../geometry/vec';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { Units } from '../../types/model';
import { itemName } from '../convert/furnitureMatch';
import { canShareScan, saveScan, shareScan } from '../files/shareScan';
import { clearUnfinished } from '../saved/unfinished';
import { useScanStore, type ScanReview } from '../scanStore';
import { PlainButton, PrimaryButton } from '../ui/buttons';
import { createPlan, type PlanExtras, type PlanTarget } from './createPlan';
import { draftRooms, patchItem, patchOpening, patchWall } from './draftOps';
import type { Layers, Selection } from './PlanEditor';
import { SelectionFields } from './SelectionFields';
import { isEmptyFloor } from './writeDraft';

/** Right-hand side of the review: what was found, the selected thing, and "Create plan". */

interface Props {
  review: ScanReview;
  units: Units;
  selection: Selection;
  onSelect: (s: Selection) => void;
  layers: Layers;
  onLayers: (l: Layers) => void;
  opacity: number;
  onOpacity: (v: number) => void;
}

const LAYER_NAMES: [keyof Layers, string][] = [['scan', 'Scan'], ['walls', 'Walls'], ['openings', 'Doors, windows'], ['items', 'Furniture'], ['path', 'Your path']];
const KIND_NAMES = { door: 'Door', window: 'Window', opening: 'Opening' };

export function ReviewPanel({ review, units, selection, onSelect, layers, onLayers, opacity, onOpacity }: Props) {
  const { draft, scan, file } = review;
  const { edit } = useScanStore.getState();
  const rooms = draftRooms(draft);
  const kept = (list: { include: boolean }[]) => list.filter((e) => e.include).length;

  return (
    <aside className="flex max-h-[52%] w-full shrink-0 flex-col border-t border-neutral-200 bg-white md:max-h-none md:w-80 md:border-l md:border-t-0 dark:border-neutral-700 dark:bg-neutral-900">
      <div className="fp-scroll min-h-0 flex-1 overflow-y-auto p-4">
        <h2 className="font-semibold">Check the plan</h2>
        <p className={`mt-1 text-sm text-neutral-500 dark:text-neutral-400 ${selection ? 'hidden md:block' : ''}`}>
          Drag anything that sits wrong. Tap a length to enter the real one. Dashed items are uncertain and left out until you tick them.
        </p>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center" data-testid="scan-summary">
          <Figure label={rooms.length === 1 ? 'room' : 'rooms'} value={String(rooms.length)} />
          <Figure label="floor area" value={formatArea(rooms.reduce((s, r) => s + r.area, 0), units)} />
          <Figure label={draft.heightMeasured ? 'height' : 'height (guess)'} value={formatLength(draft.height, units)} />
        </dl>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {LAYER_NAMES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={layers[id]}
              data-testid={`layer-${id}`}
              onClick={() => onLayers({ ...layers, [id]: !layers[id] })}
              className={`min-h-8 rounded-full border px-3 text-xs font-medium ${layers[id] ? 'border-sky-600 bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200' : 'border-neutral-300 text-neutral-500 dark:border-neutral-600'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {layers.scan && (
          <label className="mt-3 flex items-center gap-3 text-sm">
            Scan strength
            <input type="range" min={0.1} max={1} step={0.05} value={opacity} onChange={(e) => onOpacity(Number(e.target.value))} className="flex-1 accent-sky-600" />
          </label>
        )}

        {selection && <SelectionFields key={selection.id} draft={draft} selection={selection} units={units} onSelect={onSelect} />}

        <List title="Walls" count={`${kept(draft.walls)} of ${draft.walls.length}`}>
          {draft.walls.map((w) => (
            <Row
              key={w.id}
              testid="row-wall"
              name={formatLength(dist(w.start, w.end), units)}
              detail={w.measuredThickness ? `${Math.round(w.thickness * 100)} cm thick` : 'thickness assumed'}
              confidence={w.confidence}
              include={w.include}
              active={selection?.id === w.id}
              onPick={() => onSelect({ type: 'wall', id: w.id })}
              onInclude={(include) => edit((d) => patchWall(d, w.id, { include }))}
            />
          ))}
        </List>
        <List title="Doors and windows" count={`${kept(draft.openings)} of ${draft.openings.length}`}>
          {draft.openings.map((o) => (
            <Row
              key={o.id}
              testid="row-opening"
              name={KIND_NAMES[o.kind]}
              detail={`${formatLength(o.width, units)} wide`}
              confidence={o.confidence}
              include={o.include}
              active={selection?.id === o.id}
              onPick={() => onSelect({ type: 'opening', id: o.id })}
              onInclude={(include) => edit((d) => patchOpening(d, o.id, { include }))}
            />
          ))}
        </List>
        <List title="Furniture" count={`${kept(draft.items)} of ${draft.items.length}`}>
          {draft.items.map((i) => (
            <Row
              key={i.id}
              testid="row-item"
              name={itemName(i.catalogItemId)}
              detail={`${i.size.w.toFixed(1)} × ${i.size.d.toFixed(1)} m`}
              confidence={i.confidence}
              include={i.include}
              active={selection?.id === i.id}
              onPick={() => onSelect({ type: 'item', id: i.id })}
              onInclude={(include) => edit((d) => patchItem(d, i.id, { include }))}
            />
          ))}
        </List>
      </div>

      <CreateBar review={review} />
      <div className="flex gap-2 px-4 pb-4">
        <PlainButton testid="scan-save" onClick={() => saveScan(scan.name, file)} className="flex-1">
          <Download size={16} /> Save scan
        </PlainButton>
        {canShareScan(scan.name, file) && (
          <PlainButton testid="scan-share" onClick={() => void shareScan(scan.name, file)} className="flex-1">
            <Share2 size={16} /> Send
          </PlainButton>
        )}
      </div>
    </aside>
  );
}

function CreateBar({ review }: { review: ScanReview }) {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const floor = useProjectStore((s) => getFloor(s.doc, activeFloorId));
  const empty = isEmptyFloor(floor);
  const [target, setTarget] = useState<PlanTarget>(empty ? 'replace' : 'new');
  const site = useProjectStore((s) => s.doc.site);
  const bareSite = !site.zones.length && !site.fences.length && site.roof.kind === 'none';
  const [extras, setExtras] = useState<PlanExtras>({ complete: true, outdoors: true });
  const { setBusy, setError, closeReview } = useScanStore.getState();
  const [failed, setFailed] = useState(false);

  const create = async () => {
    setBusy('Creating the plan');
    try {
      await createPlan(review, target, { ...extras, outdoors: extras.outdoors && bareSite });
      closeReview();
      void clearUnfinished().catch(() => undefined);
      useViewStore.getState().setMode('design');
    } catch (e) {
      console.error('[scan]', e);
      setFailed(true);
      setError(null);
    }
  };

  return (
    <div className="border-t border-neutral-200 p-4 dark:border-neutral-700">
      {!empty && (
        <label className="mb-3 block text-sm">
          Put it on
          <select data-testid="plan-target" value={target} onChange={(e) => setTarget(e.target.value as PlanTarget)} className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-transparent px-2 dark:border-neutral-600 dark:bg-neutral-800">
            <option value="new">a new floor</option>
            <option value="replace">{floor?.name}, replacing what is there</option>
          </select>
        </label>
      )}
      <div className="mb-2 flex gap-x-5 md:block">
        <Extra testid="extra-complete" label="Finish the rooms" hint="Lamps, curtains, a rug, chairs" checked={extras.complete} onChange={(complete) => setExtras({ ...extras, complete })} />
        {bareSite && (
          <Extra testid="extra-outdoors" label="Garden and roof" hint="Untick for a flat" checked={extras.outdoors} onChange={(outdoors) => setExtras({ ...extras, outdoors })} />
        )}
      </div>
      {failed && (
        <p role="alert" className="mb-2 text-sm text-red-600 dark:text-red-400">
          The scan could not be stored. Free some space in this browser and try again.
        </p>
      )}
      <PrimaryButton testid="create-plan" disabled={!review.draft.walls.some((w) => w.include)} onClick={() => void create()} className="w-full">
        Create plan
      </PrimaryButton>
    </div>
  );
}

function Extra({ label, hint, checked, onChange, testid }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void; testid: string }) {
  return (
    <label className="flex min-h-9 items-center gap-2.5 text-sm">
      <input type="checkbox" checked={checked} data-testid={testid} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-sky-600" />
      <span className="font-medium">{label}</span>
      <span className="hidden truncate text-neutral-500 md:inline dark:text-neutral-400">{hint}</span>
    </label>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-neutral-100 px-1 py-2 dark:bg-neutral-800">
      <dd className="font-semibold tabular-nums">{value}</dd>
      <dt className="text-xs text-neutral-500 dark:text-neutral-400">{label}</dt>
    </div>
  );
}

function List({ title, count, children }: { title: string; count: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="flex justify-between text-sm font-semibold">
        {title} <span className="font-normal text-neutral-500">{count}</span>
      </h3>
      <ul className="mt-1.5">{children}</ul>
    </section>
  );
}

interface RowProps {
  name: string;
  detail: string;
  confidence: number;
  include: boolean;
  active: boolean;
  testid: string;
  onPick: () => void;
  onInclude: (v: boolean) => void;
}

function Row({ name, detail, confidence, include, active, testid, onPick, onInclude }: RowProps) {
  const [word, colour] = confidence >= 0.75 ? ['sure', 'bg-emerald-500'] : confidence >= 0.5 ? ['likely', 'bg-amber-500'] : ['unsure', 'bg-red-500'];
  return (
    <li data-testid={testid} className={`flex items-center gap-2.5 rounded-md px-2 ${active ? 'bg-sky-100 dark:bg-sky-950' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}>
      <input type="checkbox" checked={include} onChange={(e) => onInclude(e.target.checked)} aria-label={`Use this: ${name}`} className="h-4 w-4 accent-sky-600" />
      <button type="button" onClick={onPick} className="flex min-h-9 flex-1 items-center gap-2 text-left text-sm">
        <span className="font-medium">{name}</span>
        <span className="flex-1 truncate text-neutral-500 dark:text-neutral-400">{detail}</span>
        <span className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400" title={`${Math.round(confidence * 100)}% certain`}>
          <span className={`h-2 w-2 rounded-full ${colour}`} /> {word}
        </span>
      </button>
    </li>
  );
}
