import { Trash2 } from 'lucide-react';
import { Button } from '../../components/ui';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import type { BedPlanting, FenceRun, SiteZone, SiteZoneKind } from '../../types/model';
import { FENCE_DEFAULTS, FENCE_STYLES, ZONE_DEFAULTS, ZONE_KINDS } from '../constants';
import { PLANTINGS } from '../planting/plantingPlan';
import { LengthField, OutdoorMaterialField, Section, SelectField, TextField } from './fields';

/** Properties of the selected zone or fence. */
export function SelectedSiteEntity({ refType, id }: { refType: 'zone' | 'fence'; id: string }) {
  const zone = useProjectStore((s) => (refType === 'zone' ? s.doc.site.zones.find((z) => z.id === id) : undefined));
  const fence = useProjectStore((s) => (refType === 'fence' ? s.doc.site.fences.find((f) => f.id === id) : undefined));
  if (!zone && !fence) return null;
  return (
    <div data-testid="site-selection" className="border-b border-line">
      <Section title={zone ? 'Selected area' : 'Selected fence'}>
      {zone && <ZoneFields zone={zone} />}
      {fence && <FenceFields fence={fence} />}
      <Button
        variant="danger"
        data-testid="site-delete"
        onClick={() => {
          useProjectStore.getState().removeSiteEntities([id]);
          useSelectionStore.getState().clearSelection();
        }}
        className="mt-1"
      >
        <Trash2 size={14} /> Delete
      </Button>
      </Section>
    </div>
  );
}

function ZoneFields({ zone }: { zone: SiteZone }) {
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
      <OutdoorMaterialField label={defaults.materialLabel} testid="zone-material" value={zone.materialId} use="paving" onChange={(materialId) => update({ materialId })} />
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
        <OutdoorMaterialField
          label="Material"
          testid="fence-material"
          value={fence.materialId}
          use={fence.style === 'wall' ? 'facade' : 'timber'}
          onChange={(materialId) => update({ materialId })}
        />
      )}
    </>
  );
}
