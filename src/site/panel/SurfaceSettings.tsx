import { useProjectStore } from '../../state/projectStore';
import type { RoofKind, RoofSettings } from '../../types/model';
import { outdoorMaterials, Section, SelectField, SliderField } from './fields';

const ROOF_KINDS: { value: RoofKind; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'flat', label: 'Flat' },
  { value: 'gable', label: 'Gable' },
  { value: 'hip', label: 'Hip' },
];

/** Facade, ground and roof of the whole site. */
export function SurfaceSettings() {
  const site = useProjectStore((s) => s.doc.site);
  const materials = useProjectStore((s) => s.doc.materials);
  const updateSite = useProjectStore((s) => s.updateSite);
  const { roof } = site;
  const setRoof = (patch: Partial<RoofSettings>) => updateSite({ roof: { ...roof, ...patch } });
  const pitched = roof.kind === 'gable' || roof.kind === 'hip';
  return (
    <>
      <Section title="Surfaces">
        <SelectField label="Facade" testid="site-facade" value={site.facadeMaterialId} options={outdoorMaterials(materials, 'facade', site.facadeMaterialId)} onChange={(facadeMaterialId) => updateSite({ facadeMaterialId })} />
        <SelectField label="Ground" testid="site-ground" value={site.groundMaterialId} options={outdoorMaterials(materials, 'ground', site.groundMaterialId)} onChange={(groundMaterialId) => updateSite({ groundMaterialId })} />
      </Section>
      <Section title="Roof">
        <SelectField label="Shape" testid="site-roof-kind" value={roof.kind} options={ROOF_KINDS} onChange={(kind) => setRoof({ kind: kind as RoofKind })} />
        {pitched && (
          <>
            <SelectField label="Covering" testid="site-roof-material" value={roof.materialId} options={outdoorMaterials(materials, 'roof', roof.materialId)} onChange={(materialId) => setRoof({ materialId })} />
            <SliderField label="Pitch" testid="site-roof-pitch" value={roof.pitchDeg} min={10} max={55} step={1} format={(v) => `${v}°`} onChange={(pitchDeg) => setRoof({ pitchDeg })} />
          </>
        )}
        {roof.kind !== 'none' && (
          <SliderField label="Overhang" testid="site-roof-overhang" value={roof.overhang} min={0} max={1.2} step={0.05} format={(v) => `${Math.round(v * 100)} cm`} onChange={(overhang) => setRoof({ overhang })} />
        )}
      </Section>
    </>
  );
}
