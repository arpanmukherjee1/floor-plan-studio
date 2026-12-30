import { RotateCw } from 'lucide-react';
import { useProjectStore } from '../../../state/projectStore';
import { useSelectionStore } from '../../../state/selectionStore';
import { changeMarkings, changeMembers, moveMember, turnMarkings } from '../../../structures/edit';
import { kindName, memberName } from '../../../structures/labels';
import type { Floor, Id, StructuralMember, SurfaceMarking } from '../../../types/model';
import { MaterialField } from '../../materials/MaterialField';
import { Button, Field, Section, SelectField, TextField, ToggleField } from '../../ui';
import { LengthField } from './LengthField';

const SHAPES: { value: StructuralMember['section']['shape']; label: string }[] = [
  { value: 'I', label: 'I-section' }, { value: 'rect', label: 'Rectangular' }, { value: 'round', label: 'Round' }, { value: 'truss', label: 'Lattice' },
];

/** The value all of them share, else that of the first. */
const common = <T, V>(list: T[], get: (x: T) => V): V => get(list[0]);

export function MemberProperties({ floor, ids }: { floor: Floor; ids: Id[] }) {
  const members = floor.structure?.filter((m) => ids.includes(m.id)) ?? [];
  if (!members.length) return null;
  const change = (f: (m: StructuralMember) => StructuralMember) => changeMembers(floor.id, ids, (m) => ({ ...f(m), auto: false }));
  const section = (patch: Partial<StructuralMember['section']>) => change((m) => ({ ...m, section: { ...m.section, ...patch } }));
  const [m] = members;
  const upright = members.every((x) => x.kind === 'column');
  const length = Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y, m.to.z - m.from.z);
  const sameKind = members.every((x) => x.kind === m.kind);
  return (
    <>
      <Section title={members.length > 1 ? `${members.length} ${sameKind ? `${kindName(m.kind).toLowerCase()}s` : 'members'}` : memberName(m)}>
        {members.length === 1 && <TextField label="Name" testid="member-label" value={m.label ?? ''} onChange={(label) => change((x) => ({ ...x, label: label || undefined }))} />}
        {members.length === 1 && !upright && <Field label="Length"><span className="pr-2 tabular-nums">{length.toFixed(2)} m</span></Field>}
        {sameKind && (floor.structure?.filter((x) => x.kind === m.kind).length ?? 0) > members.length && (
          <SelectSame floor={floor} kind={m.kind} />
        )}
      </Section>
      <Section title="Section">
        <SelectField label="Shape" testid="member-shape" value={common(members, (x) => x.section.shape)} options={SHAPES} onChange={(shape) => section({ shape: shape as StructuralMember['section']['shape'] })} />
        <LengthField label="Width" testid="member-width" value={common(members, (x) => x.section.w)} min={0.02} max={20} step={0.01} onChange={(w) => section({ w })} />
        <LengthField label="Depth" testid="member-depth" value={common(members, (x) => x.section.d)} min={0.02} max={6} step={0.01} onChange={(d) => section({ d })} />
        <MaterialField label="Finish" testid="member-material" value={common(members, (x) => x.materialId)} onChange={(materialId) => change((x) => ({ ...x, materialId }))} />
      </Section>
      <Section title="Position">
        {upright && <LengthField label="Height" testid="member-height" value={Math.max(m.from.y, m.to.y)} min={0.2} max={60} onChange={(y) => change((x) => ({ ...x, [x.to.y >= x.from.y ? 'to' : 'from']: { ...(x.to.y >= x.from.y ? x.to : x.from), y } }))} />}
        {!upright && <LengthField label="Height above floor" testid="member-height" value={m.from.y} min={-10} max={60} onChange={(y) => change((x) => moveMember(x, 0, 0, y - m.from.y))} />}
        <LengthField label="Across the plan" testid="member-x" value={m.from.x} onChange={(x0) => change((x) => moveMember(x, x0 - m.from.x, 0))} />
        <LengthField label="Down the plan" testid="member-y" value={m.from.z} onChange={(y0) => change((x) => moveMember(x, 0, y0 - m.from.z))} />
      </Section>
    </>
  );
}

function SelectSame({ floor, kind }: { floor: Floor; kind: StructuralMember['kind'] }) {
  return (
    <Button className="mt-1" data-testid="member-select-same" onClick={() => useSelectionStore.getState().select(floor.structure!.filter((x) => x.kind === kind).map((x) => ({ type: 'member', id: x.id })))}>
      Select every {kindName(kind).toLowerCase()} on this storey
    </Button>
  );
}

const NONE: SurfaceMarking[] = [];

export function MarkingProperties({ ids }: { ids: Id[] }) {
  const all = useProjectStore((s) => s.doc.site.markings) ?? NONE;
  const chosen = all.filter((m) => ids.includes(m.id));
  if (!chosen.length) return null;
  const change = (patch: Partial<SurfaceMarking>) => changeMarkings(ids, (m) => ({ ...m, ...patch }));
  const [m] = chosen;
  const lines = chosen.filter((x) => !x.filled);
  return (
    <>
      <Section title={chosen.length > 1 ? `${m.group ?? 'Markings'}: ${chosen.length} lines` : 'Marking'}>
        {chosen.length === 1 && <TextField label="Name" testid="marking-name" value={m.name} onChange={(name) => change({ name })} />}
        <Field label="Colour">
          <input type="color" data-testid="marking-color" value={m.color} onChange={(e) => change({ color: e.target.value })} className="h-7 w-14 cursor-pointer rounded border border-line bg-field" />
        </Field>
        {lines.length > 0 && <LengthField label="Line width" testid="marking-width" value={lines[0].width} min={0.02} max={2} step={0.01} onChange={(width) => change({ width })} />}
        {lines.length > 0 && <LengthField label="Dash (0 = solid)" testid="marking-dash" value={lines[0].dash ?? 0} min={0} max={10} step={0.1} onChange={(dash) => change({ dash: dash || undefined })} />}
        {chosen.length === 1 && m.points.length > 2 && <ToggleField label="Filled" checked={m.filled} onChange={(filled) => change({ filled })} />}
        <Button className="mt-1" data-testid="marking-turn" onClick={() => { const turned = turnMarkings(chosen, 90); changeMarkings(ids, (x) => ({ ...x, points: turned.get(x.id)! })); }}>
          <RotateCw size={14} /> Turn 90°
        </Button>
      </Section>
      {chosen.length > 1 && <p className="px-4 pb-3 text-xs text-muted">Double-click a line on the plan to edit it on its own.</p>}
    </>
  );
}
