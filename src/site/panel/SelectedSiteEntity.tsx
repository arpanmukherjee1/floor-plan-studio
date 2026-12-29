import { Trash2 } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import type { BedPlanting, FenceRun, SiteZone, SiteZoneKind } from '../../types/model';
import { FENCE_DEFAULTS, FENCE_STYLES, ZONE_DEFAULTS, ZONE_KINDS } from '../constants';
import { PLANTINGS } from '../planting/plantingPlan';
import { LengthField, outdoorMaterials, SelectField, TextField } from './fields';

/** Properties of the selected zone or fence. */
export function SelectedSiteEntity({ refType, id }: { refType: 'zone' | 'fence'; id: string }) {
  const zone = useProjectStore((s) => (refType === 'zone' ? s.doc.site.zones.find((z) => z.id === id) : undefined));
  const fence = useProjectStore((s) => (refType === 'fence' ? s.doc.site.fences.find((f) => f.id === id) : undefined));
  if (!zone && !fence) return null;
  return (
    <div data-testid="site-selection" className="flex flex-col gap-2 border-b border-neutral-200 px-3 pb-3 pt-1 dark:border-neutral-700">
      {zone && <ZoneFields zone={zone} />}
      {fence && <FenceFields fence={fence} />}
      <button
        data-testid="site-delete"
        onClick={() => {
          useProjectStore.getState().removeSiteEntities([id]);
          useSelectionStore.getState().clearSelection();
        }}
        className="flex items-center justify-center gap-1.5 rounded bg-red-500/90 px-2 py-1 text-sm text-white hover:bg-red-500"
      >
        <Trash2 size={14} /> Delete
      </button>
    </div>
  );
}

function ZoneFields({ zone }: { zone: SiteZone }) {
  const materials = useProjectStore((s) => s.doc.materials);
  const update = (patch: Partial<Omit<SiteZone, 'id'>>) => useProjectStore.getState().updateZone(zone.id, patch);
  const defaults = ZONE_DEFAULTS[zone.kind];
  const changeKind = (kind: SiteZoneKind) => {
    const d = ZONE_DEFAULTS[kind];
    const renamed = zone.name !== defaults.name;
    update({ kind, height: d.height, materialId: d.materialId, name: renamed ? zone.name : d.name });
  };
  return (
    <>
      <TextField label="Name" testid="zone-name" value={zone.name} onChange={(name) => update({ name })} />
      <SelectField label="Type" testid="zone-kind" value={zone.kind} options={ZONE_KINDS.map((k) => ({ value: k, label: ZONE_DEFAULTS[k].name }))} onChange={(k) => changeKind(k as SiteZoneKind)} />
      <SelectField label={defaults.materialLabel} testid="zone-material" value={zone.materialId} options={outdoorMaterials(materials, 'paving', zone.materialId)} onChange={(materialId) => update({ materialId })} />
      {zone.kind === 'bed' && (
        <SelectField label="Plants" testid="zone-planting" value={zone.planting ?? 'mixed'} options={PLANTINGS} onChange={(p) => update({ planting: p as BedPlanting })} />
      )}
      {defaults.heightLabel && (
        <LengthField label={defaults.heightLabel} testid="zone-height" value={zone.height} min={0.01} max={zone.kind === 'pool' ? 3 : 1.5} onChange={(height) => update({ height })} />
      )}
    </>
  );
}

function FenceFields({ fence }: { fence: FenceRun }) {
  const materials = useProjectStore((s) => s.doc.materials);
  const update = (patch: Partial<Omit<FenceRun, 'id'>>) => useProjectStore.getState().updateFence(fence.id, patch);
  return (
    <>
      <SelectField
        label="Style"
        testid="fence-style"
        value={fence.style}
        options={FENCE_STYLES.map((s) => ({ value: s, label: FENCE_DEFAULTS[s].label }))}
        onChange={(s) => {
          const style = s as FenceRun['style'];
          update({ style, height: FENCE_DEFAULTS[style].height, materialId: FENCE_DEFAULTS[style].materialId });
        }}
      />
      <LengthField label="Height" testid="fence-height" value={fence.height} min={0.3} max={3} onChange={(height) => update({ height })} />
      {fence.style !== 'hedge' && (
        <SelectField
          label="Material"
          testid="fence-material"
          value={fence.materialId}
          options={outdoorMaterials(materials, fence.style === 'wall' ? 'facade' : 'timber', fence.materialId)}
          onChange={(materialId) => update({ materialId })}
        />
      )}
    </>
  );
}
