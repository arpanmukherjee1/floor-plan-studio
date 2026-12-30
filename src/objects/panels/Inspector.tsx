import { Pencil } from 'lucide-react';
import type { CatalogMount, CustomObject, CustomPart, Vec3 } from '../../types/model';
import { toMesh } from '../geometry/toMesh';
import { MaterialPicker } from '../materials/MaterialPicker';
import { addPiping, editSelected, patchPart, renameGroup } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';
import { useProjectStore } from '../../state/projectStore';
import { CageTools } from './CageTools';
import { NumberField, Section, SelectField, Slider, TextButton, useLengthUnit } from './controls';
import { MovementSection } from './MovementSection';
import { AxisHeads, GroupName, LightSection, PaddingControls, TexturePlacement } from './PartSections';

const DEG = 180 / Math.PI;

/** Right panel: numbers and finish of the selected part(s), or the object's own settings. */
export function Inspector({ object }: { object: CustomObject }) {
  const { selected, scope } = useStudioStore();
  const parts = object.parts.filter((p) => selected.includes(p.id));
  const group = parts[0]?.group;
  const oneGroup = !!group && parts.every((p) => p.group === group);
  return (
    <aside data-testid="studio-inspector" className="fp-scroll w-72 shrink-0 overflow-y-auto border-l border-neutral-200 dark:border-neutral-700">
      {parts.length === 0 && <ObjectSettings object={object} />}
      {parts.length === 1 && scope === 'cage' && <CageTools part={parts[0]} />}
      {parts.length === 1 && scope !== 'cage' && (
        <>
          <Placement part={parts[0]} />
          <Shape part={parts[0]} />
        </>
      )}
      {parts.length > 1 && (
        <Section title={`${parts.length} parts selected`}>
          {oneGroup
            ? <GroupName key={group} name={group} onRename={(to) => renameGroup(group, to)} />
            : <p className="text-xs text-neutral-500 dark:text-neutral-400">Move, mirror, align or re-finish them together. Ctrl+G makes them a group.</p>}
        </Section>
      )}
      {parts.length > 0 && scope !== 'cage' && (
        <Section title="Material">
          <MaterialPicker
            value={parts.every((p) => p.materialId === parts[0].materialId) ? parts[0].materialId : ''}
            onChange={(materialId) => editSelected((all) => all.map((p) => ({ ...p, materialId })))}
          />
        </Section>
      )}
      {parts.length > 0 && scope !== 'cage' && (
        <>
          <TexturePlacement parts={parts} />
          <LightSection parts={parts} />
        </>
      )}
      {scope !== 'cage' && <MovementSection object={object} />}
    </aside>
  );
}

function ObjectSettings({ object }: { object: CustomObject }) {
  const upsert = useProjectStore((s) => s.upsertCustomObject);
  const hint = { ceiling: 'Hangs with its highest part at the ceiling.', wall: 'Hangs at eye level with its back to the wall.', surface: 'Rests on the furniture it is dropped on.', floor: '' }[object.mount ?? 'floor'];
  return (
    <Section title="Object">
      <SelectField
        label="Stands on"
        testid="object-mount"
        value={object.mount ?? 'floor'}
        options={[{ value: 'floor', label: 'Floor' }, { value: 'surface', label: 'Table or shelf' }, { value: 'wall', label: 'Wall' }, { value: 'ceiling', label: 'Ceiling' }]}
        onChange={(mount) => upsert({ ...object, mount: mount as CatalogMount })}
      />
      <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
        {hint} {object.parts.length ? 'Select a part to edit it. The front is the side you see when the object opens.' : 'Add a part from the list on the left.'}
      </p>
    </Section>
  );
}

function Triple({ label, value, onCommit, testid, digits }: { label: string; value: Vec3; onCommit: (axis: 'x' | 'y' | 'z', v: number) => void; testid: string; digits?: number }) {
  return (
    <div className="grid grid-cols-[62px_1fr_1fr_1fr] items-center gap-1 py-0.5">
      <span className="text-xs text-neutral-500 dark:text-neutral-400">{label}</span>
      {(['x', 'y', 'z'] as const).map((k) => (
        <NumberField key={k} label={`${label} ${k}`} testid={`${testid}-${k}`} value={value[k]} digits={digits} step={1} onCommit={(v) => onCommit(k, v)} />
      ))}
    </div>
  );
}

function Placement({ part }: { part: CustomPart }) {
  const unit = useLengthUnit();
  const show = (v: Vec3): Vec3 => ({ x: unit.toDisplay(v.x), y: unit.toDisplay(v.y), z: unit.toDisplay(v.z) });
  return (
    <Section title={part.name} action={<span className="text-[11px] text-neutral-500 dark:text-neutral-400">{unit.suffix}</span>}>
      <AxisHeads names={['Width', 'Height', 'Depth']} />
      <Triple label="Size" testid="part-size" value={show(part.size)} onCommit={(k, v) => patchPart(part.id, { size: { ...part.size, [k]: Math.max(0.001, unit.toMetres(v)) } })} />
      <AxisHeads names={['Right', 'Up', 'Front']} />
      <Triple label="Position" testid="part-position" value={show(part.position)} onCommit={(k, v) => patchPart(part.id, { position: { ...part.position, [k]: unit.toMetres(v) } })} />
      <Triple
        label="Rotation"
        testid="part-rotation"
        digits={0}
        value={{ x: part.rotation.x * DEG, y: part.rotation.y * DEG, z: part.rotation.z * DEG }}
        onCommit={(k, v) => patchPart(part.id, { rotation: { ...part.rotation, [k]: v / DEG } })}
      />
    </Section>
  );
}

function Shape({ part }: { part: CustomPart }) {
  const unit = useLengthUnit();
  const { setScope, scope } = useStudioStore();
  const patch = (p: Partial<CustomPart>) => patchPart(part.id, p);
  const outlined = part.shape === 'lathe' || part.shape === 'extrude';
  const half = Math.min(part.size.x, part.size.y, part.size.z) / 2;
  const deg = (v: number) => `${Math.round(v * DEG)}°`;
  return (
    <Section title="Shape">
      {part.shape !== 'mesh' && part.shape !== 'sphere' && part.shape !== 'torus' && (
        <Slider label="Edge radius" testid="part-bevel" min={0} max={Math.min(half, 0.1)} step={0.0005} value={part.bevel} onChange={(bevel) => patch({ bevel })} format={(v) => `${unit.toDisplay(v).toFixed(1)} ${unit.suffix}`} />
      )}
      <Slider label={outlined ? 'Curve' : 'Smoothing'} testid="part-subdivision" min={0} max={3} step={1} value={part.subdivision} onChange={(subdivision) => patch({ subdivision })} format={(v) => String(v)} />
      <Slider label="Taper" testid="part-taper" min={-1} max={1} step={0.01} value={part.taper} onChange={(taper) => patch({ taper })} />
      <Slider label="Twist" testid="part-twist" min={-Math.PI} max={Math.PI} step={Math.PI / 180} value={part.twist} onChange={(twist) => patch({ twist })} format={deg} />
      <Slider label="Bend" testid="part-bend" min={-Math.PI} max={Math.PI} step={Math.PI / 180} value={part.bend} onChange={(bend) => patch({ bend })} format={deg} />
      {!outlined && part.subdivision > 0 && <PaddingControls part={part} onPiping={() => addPiping(part)} />}
      <div className="mt-2 flex gap-1.5">
        {outlined && <TextButton testid="edit-profile" primary={scope !== 'profile'} onClick={() => setScope(scope === 'profile' ? 'parts' : 'profile')}><Pencil size={13} /> {scope === 'profile' ? 'Close outline' : 'Edit outline'}</TextButton>}
        <TextButton
          testid="edit-mesh"
          onClick={() => {
            const next = toMesh(part);
            if (next !== part) editSelected(() => [next]);
            setScope('cage');
          }}
        >
          <Pencil size={13} /> {part.shape === 'mesh' ? 'Edit mesh' : 'Convert to mesh'}
        </TextButton>
      </div>
    </Section>
  );
}
