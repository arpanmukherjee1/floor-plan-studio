import { useState } from 'react';
import { Button } from '../../components/ui';
import { isEmptyFloor } from '../../scan/review/writeDraft';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { DEFAULT_ZOOM, useViewStore } from '../../state/viewStore';
import { createStoreys, type CreateOptions } from '../createStoreys';
import { useImport } from '../importStore';
import { usePlanImport } from '../PlanImport';
import { clearSaved } from '../saved';

interface CreateChoice {
  options: CreateOptions;
  set: (patch: Partial<CreateOptions>) => void;
  empty: boolean;
  bareSite: boolean;
}

export function useCreateOptions(): CreateChoice {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const empty = useProjectStore((s) => isEmptyFloor(getFloor(s.doc, activeFloorId)));
  const bareSite = useProjectStore(({ doc: { site } }) => !site.zones.length && !site.fences.length && site.roof.kind === 'none');
  const [options, setOptions] = useState<CreateOptions>({ target: empty ? 'replace' : 'new', furnish: false, complete: true, outdoors: false });
  return { options, set: (patch) => setOptions((o) => ({ ...o, ...patch })), empty, bareSite };
}

export function CreateOptionTicks({ options, set, bareSite }: CreateChoice) {
  return (
    <fieldset className="mt-4 border-t border-line pt-3">
      <legend className="sr-only">Add to the plan</legend>
      <p className="text-sm font-semibold">Add to the plan</p>
      <Tick testid="import-furnish" label="Furniture, by room name" checked={options.furnish} onChange={(furnish) => set({ furnish })} />
      <Tick testid="import-complete" label="Lamps and curtains" checked={options.complete} onChange={(complete) => set({ complete })} />
      {bareSite && <Tick testid="import-outdoors" label="Garden and roof" checked={options.outdoors} onChange={(outdoors) => set({ outdoors })} />}
    </fieldset>
  );
}

/** Where the plan goes, and the button that creates it. */
export function CreateBar({ options, set, empty, bareSite }: CreateChoice) {
  const sheets = useImport((s) => s.sheets);
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const floorName = useProjectStore((s) => getFloor(s.doc, activeFloorId)?.name);
  const usable = sheets.filter((s) => s.draft.walls.some((w) => w.include));
  const unsure = usable.filter((s) => !s.scale.trusted);

  const create = () => {
    createStoreys(usable, { ...options, outdoors: options.outdoors && bareSite });
    void clearSaved().catch(() => undefined);
    const view = useViewStore.getState();
    view.setMode('design');
    view.setView2D({ panX: 0, panY: 0, zoom: DEFAULT_ZOOM }); // the start values make the editor show the whole plan
    usePlanImport.getState().close();
  };

  return (
    <div className="border-t border-line p-4 max-md:py-3">
      {!empty && (
        <label className="mb-3 flex items-center gap-2 text-sm">
          Put it on
          <select data-testid="import-target" value={options.target} onChange={(e) => set({ target: e.target.value as CreateOptions['target'] })} className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-panel px-2">
            <option value="new">a new storey</option>
            <option value="replace">{floorName}, replacing it</option>
          </select>
        </label>
      )}
      {unsure.length > 0 && (
        <p className={`mb-2 text-[13px] text-amber-700 dark:text-amber-400 ${sheets.length > 1 ? '' : 'max-md:hidden'}`}>
          {sheets.length > 1 ? `The size of ${unsure.map((s) => s.title).join(', ')} is a guess.` : 'The size is a guess. Mark a known length first.'}
        </p>
      )}
      <Button variant="primary" className="h-11 w-full text-sm" data-testid="import-create" disabled={!usable.length} onClick={create}>
        {usable.length > 1 ? `Create ${usable.length} storeys` : 'Create the plan'}
      </Button>
    </div>
  );
}

function Tick({ label, checked, onChange, testid }: { label: string; checked: boolean; onChange: (v: boolean) => void; testid: string }) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-sm">
      <input type="checkbox" data-testid={testid} checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-(--accent)" />
      {label}
    </label>
  );
}
