import { useState } from 'react';
import {
  AlignCenterVertical, ArrowLeft, Box, Combine, Copy, Download, FlipHorizontal2, Focus, Grid3x3, LayoutGrid, Magnet, MapPin,
  MousePointer2, Move3d, Rotate3d, Save, Scale3d, Ungroup,
} from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import type { CustomObject, CustomPart } from '../../types/model';
import { alignParts, copyPart, dropToFloor, linearArray, mirrorName, mirrorPart, radialArray, restOnBelow, type AlignEdge, type AxisName } from '../model/partOps';
import { addCopies, currentObject, duplicateSelected, editSelected, groupSelected, placeInPlan, saveAndClose, selectedParts, ungroupSelected } from '../state/objectActions';
import { useStudioStore, type Gizmo } from '../state/studioStore';
import { IconButton, NumberField, Segmented, TextButton, useLengthUnit } from './controls';

const GIZMOS: { id: Gizmo; label: string; Icon: typeof Move3d }[] = [
  { id: 'select', label: 'Select (Q)', Icon: MousePointer2 },
  { id: 'translate', label: 'Move (W)', Icon: Move3d },
  { id: 'rotate', label: 'Rotate (E)', Icon: Rotate3d },
  { id: 'scale', label: 'Scale (R)', Icon: Scale3d },
];

const Divider = () => <span className="mx-1 h-5 w-px bg-neutral-300 dark:bg-neutral-600" />;

/** Top strip: name, handles, layout tools, save and place. */
export function Toolbar({ object }: { object: CustomObject }) {
  const { gizmo, snap, snapStep, showGrid, selected, scope, returnTo, set, frame } = useStudioStore();
  const [open, setOpen] = useState<'array' | 'align' | 'export' | null>(null);
  const toggle = (menu: typeof open) => setOpen(open === menu ? null : menu);
  const [busy, setBusy] = useState(false);
  const unit = useLengthUnit();
  const upsert = useProjectStore((s) => s.upsertCustomObject);
  const none = !selected.length || scope !== 'parts';
  const grouped = !none && object.parts.some((p) => p.group && selected.includes(p.id));
  const mirror = (axis: 'x' | 'z') =>
    addCopies([selectedParts().map((p) => ({ ...mirrorPart(copyPart(p), axis), name: mirrorName(p.name, axis), group: p.group && mirrorName(p.group, axis) }))]);
  const during = (job: Promise<unknown>) => {
    setBusy(true);
    void job.finally(() => setBusy(false));
  };

  return (
    <div className="relative z-10 flex h-11 shrink-0 items-center gap-0.5 border-b border-neutral-200 px-2 dark:border-neutral-700">
      <IconButton label={returnTo ? 'Save and go back to the room' : 'Save and go back to the library'} testid="studio-back" onClick={() => during(saveAndClose())}><ArrowLeft size={16} /></IconButton>
      <input
        key={object.id + object.name}
        data-testid="object-name"
        aria-label="Object name"
        defaultValue={object.name}
        onBlur={(e) => e.target.value.trim() && e.target.value !== object.name && upsert({ ...object, name: e.target.value.trim() })}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="w-36 rounded bg-transparent px-1.5 py-1 text-sm font-medium hover:bg-neutral-200/60 focus:outline-sky-500 dark:hover:bg-neutral-800"
      />
      <Divider />
      {GIZMOS.map(({ id, label, Icon }) => (
        <IconButton key={id} label={label} testid={`gizmo-${id}`} active={gizmo === id} onClick={() => set({ gizmo: id })}><Icon size={16} /></IconButton>
      ))}
      <Divider />
      <IconButton label="Snap to steps and to other parts" testid="studio-snap" active={snap} onClick={() => set({ snap: !snap })}><Magnet size={16} /></IconButton>
      <div className="w-12"><NumberField label="Snap step" value={unit.toDisplay(snapStep)} digits={2} onCommit={(v) => set({ snapStep: Math.max(0.0005, unit.toMetres(v)) })} /></div>
      <span className="text-xs text-neutral-500">{unit.suffix}</span>
      <Divider />
      <IconButton label="Duplicate (Ctrl+D)" testid="toolbar-duplicate" disabled={none} onClick={duplicateSelected}><Copy size={16} /></IconButton>
      <IconButton label="Mirrored copy, left/right" testid="mirror-x" disabled={none} onClick={() => mirror('x')}><FlipHorizontal2 size={16} /></IconButton>
      <IconButton label="Mirrored copy, front/back" testid="mirror-z" disabled={none} onClick={() => mirror('z')}><FlipHorizontal2 size={16} className="rotate-90" /></IconButton>
      <IconButton label="Row or circle of copies" testid="array-open" disabled={none} active={open === 'array'} onClick={() => toggle('array')}><LayoutGrid size={16} /></IconButton>
      <IconButton label="Align" testid="align-open" disabled={none} active={open === 'align'} onClick={() => toggle('align')}><AlignCenterVertical size={16} /></IconButton>
      {grouped
        ? <IconButton label="Ungroup (Ctrl+Shift+G)" testid="part-ungroup" onClick={ungroupSelected}><Ungroup size={16} /></IconButton>
        : <IconButton label="Group (Ctrl+G)" testid="part-group" disabled={none || selected.length < 2} onClick={groupSelected}><Combine size={16} /></IconButton>}
      <Divider />
      <IconButton label="Frame object (F)" testid="studio-frame" onClick={frame}><Focus size={16} /></IconButton>
      <IconButton label="Grid" testid="studio-grid" active={showGrid} onClick={() => set({ showGrid: !showGrid })}><Grid3x3 size={16} /></IconButton>

      <div className="ml-auto flex items-center gap-1.5">
        <IconButton label="Export" testid="object-export" active={open === 'export'} onClick={() => toggle('export')}><Download size={16} /></IconButton>
        <TextButton testid="object-save" disabled={busy} onClick={() => during(saveAndClose())}><Save size={14} /> {returnTo ? 'Save and go back' : 'Save'}</TextButton>
        <TextButton testid="object-place-now" primary disabled={busy || !object.parts.length} onClick={() => during(placeInPlan())}><MapPin size={14} /> Place</TextButton>
      </div>

      {open === 'array' && !none && <ArrayPopover close={() => setOpen(null)} />}
      {open === 'align' && !none && <AlignPopover />}
      {open === 'export' && (
        <Popover className="right-40">
          <TextButton testid="export-object-json" onClick={() => void import('../io/exportObject').then((m) => m.exportObjectJson(object))}>JSON (editable)</TextButton>
          <TextButton testid="export-object-glb" onClick={() => void import('../io/exportObject').then((m) => m.exportObjectGlb(object))}><Box size={14} /> GLB model</TextButton>
        </Popover>
      )}
    </div>
  );
}

function Popover({ className, children }: { className: string; children: React.ReactNode }) {
  return <div className={`absolute top-12 flex flex-col gap-2 rounded-lg border border-neutral-200 bg-white p-2.5 shadow-lg dark:border-neutral-700 dark:bg-neutral-800 ${className}`}>{children}</div>;
}

const ALIGN: { axis: AxisName; label: string; edges: [AlignEdge, string][] }[] = [
  { axis: 'x', label: 'Sideways', edges: [['min', 'Left'], ['center', 'Centre'], ['max', 'Right']] },
  { axis: 'y', label: 'Height', edges: [['min', 'Bottom'], ['center', 'Middle'], ['max', 'Top']] },
  { axis: 'z', label: 'Depth', edges: [['min', 'Back'], ['center', 'Centre'], ['max', 'Front']] },
];

function AlignPopover() {
  return (
    <Popover className="left-[440px] w-64">
      {ALIGN.map(({ axis, label, edges }) => (
        <div key={axis} className="grid grid-cols-[56px_1fr_1fr_1fr] items-center gap-1 text-xs">
          {label}
          {edges.map(([edge, name]) => <TextButton key={edge} testid={`align-${axis}-${edge}`} onClick={() => editSelected((p) => alignParts(p, axis, edge))}>{name}</TextButton>)}
        </div>
      ))}
      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Several parts line up with each other, one part with the middle of the object.</p>
      <div className="grid grid-cols-2 gap-1">
        <TextButton testid="drop-floor" onClick={() => editSelected(dropToFloor)}>Down to floor</TextButton>
        <TextButton testid="rest-below" onClick={() => editSelected((p) => restOnBelow(p, currentObject()!.parts.filter((o) => !o.hidden && !p.includes(o))))}>Rest on part below</TextButton>
      </div>
    </Popover>
  );
}

function ArrayPopover({ close }: { close: () => void }) {
  const unit = useLengthUnit();
  const [kind, setKind] = useState<'row' | 'circle'>('row');
  const [count, setCount] = useState(3);
  const [step, setStep] = useState({ x: 0.2, y: 0, z: 0 });
  const apply = () => {
    const parts: CustomPart[] = selectedParts();
    addCopies(kind === 'row' ? linearArray(parts, count, step) : radialArray(parts, count));
    close();
  };
  return (
    <Popover className="left-[410px] w-52">
      <Segmented testid="array-kind" value={kind} options={[{ value: 'row', label: 'Row' }, { value: 'circle', label: 'Circle' }]} onChange={setKind} />
      <label className="grid grid-cols-[1fr_64px] items-center text-xs">Count<NumberField testid="array-count" label="Count" value={count} digits={0} min={2} max={64} onCommit={(v) => setCount(Math.round(v))} /></label>
      {kind === 'row' && (
        <div>
          <span className="text-xs">Step x, y, z ({unit.suffix})</span>
          <div className="mt-1 grid grid-cols-3 gap-1">
            {(['x', 'y', 'z'] as const).map((k) => <NumberField key={k} testid={`array-step-${k}`} label={`Step ${k}`} value={unit.toDisplay(step[k])} onCommit={(v) => setStep({ ...step, [k]: unit.toMetres(v) })} />)}
          </div>
        </div>
      )}
      <TextButton testid="array-apply" primary onClick={apply}>Add copies</TextButton>
    </Popover>
  );
}
