import { useState } from 'react';
import {
  AlignCenterHorizontal, AlignCenterVertical, ArrowDownToLine, ArrowLeft, Box, Download, FlipHorizontal2, Focus, Grid3x3, Magnet,
  MapPin, MousePointer2, Move3d, Rotate3d, Save, Scale3d, Copy,
} from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import type { CustomObject, CustomPart } from '../../types/model';
import { alignParts, copyPart, dropToFloor, linearArray, mirrorPart, radialArray } from '../model/partOps';
import { addParts, editSelected, placeInPlan, saveAndClose, selectedParts } from '../state/objectActions';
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
  const { gizmo, snap, snapStep, showGrid, selected, scope, set, frame } = useStudioStore();
  const [arrayOpen, setArrayOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const unit = useLengthUnit();
  const upsert = useProjectStore((s) => s.upsertCustomObject);
  const none = !selected.length || scope !== 'parts';
  const mirror = (axis: 'x' | 'z') => addParts(selectedParts().map((p) => mirrorPart(copyPart(p, ' mirrored'), axis)));
  const during = (job: Promise<unknown>) => {
    setBusy(true);
    void job.finally(() => setBusy(false));
  };

  return (
    <div className="relative z-10 flex h-11 shrink-0 items-center gap-0.5 border-b border-neutral-200 px-2 dark:border-neutral-700">
      <IconButton label="Back to library" testid="studio-back" onClick={() => during(saveAndClose())}><ArrowLeft size={16} /></IconButton>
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
      <IconButton label="Snap" testid="studio-snap" active={snap} onClick={() => set({ snap: !snap })}><Magnet size={16} /></IconButton>
      <div className="w-12"><NumberField label="Snap step" value={unit.toDisplay(snapStep)} digits={2} onCommit={(v) => set({ snapStep: Math.max(0.0005, unit.toMetres(v)) })} /></div>
      <span className="text-xs text-neutral-500">{unit.suffix}</span>
      <Divider />
      <IconButton label="Mirror left/right" testid="mirror-x" disabled={none} onClick={() => mirror('x')}><FlipHorizontal2 size={16} /></IconButton>
      <IconButton label="Mirror front/back" testid="mirror-z" disabled={none} onClick={() => mirror('z')}><FlipHorizontal2 size={16} className="rotate-90" /></IconButton>
      <IconButton label="Array" testid="array-open" disabled={none} active={arrayOpen} onClick={() => setArrayOpen(!arrayOpen)}><Copy size={16} /></IconButton>
      <IconButton label="Centre left/right" testid="align-x" disabled={none} onClick={() => editSelected((p) => alignParts(p, 'x', 'center'))}><AlignCenterVertical size={16} /></IconButton>
      <IconButton label="Centre front/back" testid="align-z" disabled={none} onClick={() => editSelected((p) => alignParts(p, 'z', 'center'))}><AlignCenterHorizontal size={16} /></IconButton>
      <IconButton label="Drop to floor" testid="drop-floor" disabled={none} onClick={() => editSelected(dropToFloor)}><ArrowDownToLine size={16} /></IconButton>
      <Divider />
      <IconButton label="Frame object (F)" testid="studio-frame" onClick={frame}><Focus size={16} /></IconButton>
      <IconButton label="Grid" testid="studio-grid" active={showGrid} onClick={() => set({ showGrid: !showGrid })}><Grid3x3 size={16} /></IconButton>

      <div className="ml-auto flex items-center gap-1.5">
        <IconButton label="Export" testid="object-export" active={exportOpen} onClick={() => setExportOpen(!exportOpen)}><Download size={16} /></IconButton>
        <TextButton testid="object-save" disabled={busy} onClick={() => during(saveAndClose())}><Save size={14} /> Save</TextButton>
        <TextButton testid="object-place-now" primary disabled={busy || !object.parts.length} onClick={() => during(placeInPlan())}><MapPin size={14} /> Place in plan</TextButton>
      </div>

      {arrayOpen && !none && <ArrayPopover close={() => setArrayOpen(false)} />}
      {exportOpen && (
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

function ArrayPopover({ close }: { close: () => void }) {
  const unit = useLengthUnit();
  const [kind, setKind] = useState<'row' | 'circle'>('row');
  const [count, setCount] = useState(3);
  const [step, setStep] = useState({ x: 0.2, y: 0, z: 0 });
  const apply = () => {
    const parts: CustomPart[] = selectedParts();
    addParts(kind === 'row' ? linearArray(parts, count, step) : radialArray(parts, count));
    close();
  };
  return (
    <Popover className="left-[430px] w-52">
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
