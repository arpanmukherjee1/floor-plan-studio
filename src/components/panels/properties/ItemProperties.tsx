import { Pencil, Replace } from 'lucide-react';
import { getCatalogItem } from '../../../catalog/registry';
import { itemName, itemSlots } from '../../../render3d/edit/finishes';
import { useProjectStore } from '../../../state/projectStore';
import { useViewStore } from '../../../state/viewStore';
import type { Floor, ParamSpec, PlacedItem, Transform } from '../../../types/model';
import { MaterialField } from '../../materials/MaterialField';
import { Button, NumberField, Section, SelectField, TextField, ToggleField } from '../../ui';
import { moveItems, startReplacing } from '../itemActions';
import { LengthField } from './LengthField';

export function ItemProperties({ floor, item }: { floor: Floor; item: PlacedItem }) {
  const doc = useProjectStore((s) => s.doc);
  const updateItem = useProjectStore((s) => s.updateItem);
  const set = (patch: Partial<PlacedItem>) => updateItem(floor.id, item.id, patch);
  const setTransform = (patch: Partial<Transform>) => moveItems(floor, [{ item, to: { ...item.transform, ...patch } }]);

  const def = item.source.kind === 'catalog' ? getCatalogItem(item.source.catalogItemId) : undefined;
  const params = def?.build.kind === 'parametric' ? def.build.params : [];
  const slots = itemSlots(item, doc.customObjects);
  const { position, rotationY, scale } = item.transform;
  const degrees = ((Math.round((rotationY * 180) / Math.PI) % 360) + 360) % 360;

  return (
    <>
      <Section title="Item">
        <TextField label="Name" testid="prop-name" value={itemName(doc, item)} onChange={(name) => set({ name })} />
        <div className="mt-1 flex gap-2">
          <Button className="flex-1" data-testid="prop-replace" onClick={() => startReplacing(item.id)}>
            <Replace size={14} /> Replace
          </Button>
          {item.source.kind === 'custom' && (
            <Button className="flex-1" data-testid="prop-edit-custom" onClick={() => useViewStore.getState().setMode('objects')}>
              <Pencil size={14} /> Edit in Object Studio
            </Button>
          )}
        </div>
      </Section>
      {slots.length > 0 && (
        <Section title="Materials">
          {slots.map((s, i) => (
            <MaterialField
              key={s.key}
              label={s.label}
              testid={i === 0 ? 'prop-material' : `prop-material-${s.key}`}
              value={s.materialId}
              onChange={(id) => set({ materialOverrides: { ...item.materialOverrides, [s.key]: id } })}
            />
          ))}
        </Section>
      )}
      {params.length > 0 && (
        <Section title="Size and options">
          {params.map((p) => (
            <ParamField key={p.key} spec={p} value={item.params?.[p.key] ?? p.default} onChange={(v) => set({ params: { ...item.params, [p.key]: v } })} />
          ))}
        </Section>
      )}
      <Section title="Placement">
        <NumberField label="Rotation" suffix="°" step={15} testid="prop-rotation" value={degrees} onChange={(deg) => setTransform({ rotationY: (deg * Math.PI) / 180 })} />
        <LengthField label="Height off floor" testid="prop-elevation" value={position.y} min={-1} max={floor.height} onChange={(y) => setTransform({ position: { ...position, y } })} />
        {item.source.kind !== 'catalog' && (
          <NumberField label="Scale" suffix="×" min={0.01} max={100} testid="prop-scale" value={scale.x} onChange={(s) => setTransform({ scale: { x: s, y: s, z: s } })} />
        )}
        <ToggleField label="Lock in place" testid="prop-lock" checked={!!item.locked} onChange={(locked) => set({ locked })} />
      </Section>
    </>
  );
}

function ParamField({ spec, value, onChange }: { spec: ParamSpec; value: number | string | boolean; onChange: (v: number | string | boolean) => void }) {
  const testid = `prop-param-${spec.key}`;
  if (spec.type === 'boolean') return <ToggleField label={spec.label} testid={testid} checked={!!value} onChange={onChange} />;
  if (spec.type === 'enum')
    return <SelectField label={spec.label} testid={testid} value={String(value)} options={(spec.options ?? []).map((o) => ({ value: o, label: o[0].toUpperCase() + o.slice(1) }))} onChange={onChange} />;
  const common = { label: spec.label, testid, value: Number(value), min: spec.min, max: spec.max, step: spec.step, onChange };
  return spec.unit === 'length' ? <LengthField {...common} /> : <NumberField {...common} />;
}
