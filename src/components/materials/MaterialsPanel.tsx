// Materials tab. With something selected, a click applies the finish to it; with nothing selected it
// becomes a brush for the 3D view. Swatches can also be dragged onto surfaces.
import { PaintRoller, X } from 'lucide-react';
import { findMaterial } from '../../catalog/materials';
import { useEditStore } from '../../render3d/edit/editStore';
import { activeFace, applyFinish, finishTarget, itemSlots, namedFaces, targetLabel, targetMaterialId } from '../../render3d/edit/finishes';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { Id } from '../../types/model';
import { IconButton } from '../ui';
import { usePanelStore } from '../panels/panelStore';
import { MaterialGrid } from './MaterialGrid';
import { NewFinish } from './NewFinish';
import { Swatch } from './Swatch';

export function MaterialsPanel() {
  const doc = useProjectStore((s) => s.doc);
  const floor = getFloor(doc, useViewStore((s) => s.activeFloorId));
  const in3D = useViewStore((s) => s.mode === 'walkthrough');
  const selection = useSelectionStore((s) => s.selection);
  const surface = useEditStore((s) => s.surface);
  const along = useEditStore((s) => s.along);
  const setSurface = useEditStore((s) => s.setSurface);
  const brush = useEditStore((s) => s.brushMaterialId);
  const setBrush = useEditStore((s) => s.setBrush);
  const slotKey = usePanelStore((s) => s.materialSlot);
  const setSlot = usePanelStore((s) => s.setMaterialSlot);

  const base = selection.length === 1 ? finishTarget(selection[0], surface, along, floor, doc.customObjects) : null;
  const item = base?.kind === 'item' ? floor?.items.find((i) => i.id === base.id) : undefined;
  const wall = base?.kind === 'wall' ? floor?.walls.find((w) => w.id === base.id) : undefined;
  const faces = wall && floor ? namedFaces(floor, wall) : [];
  const slots = item ? itemSlots(item, doc.customObjects) : [];
  const target = base?.kind === 'item' && slots.some((s) => s.key === slotKey) ? { ...base, slot: slotKey! } : base;

  const pick = (id: Id) => {
    if (target && floor) applyFinish(floor.id, target, id);
    else if (in3D) setBrush(brush === id ? null : id);
  };

  // the other faces of the same thing, one click away
  const parts =
    target?.kind === 'item'
      ? slots.map((s) => ({ key: s.key, label: s.label, active: s.key === target.slot, go: () => setSlot(s.key) }))
      : target?.kind === 'wall'
        ? faces.map((f) => ({ key: f.key, label: f.label, active: f === activeFace(faces, target.side, target.along), go: () => setSurface(f.side, (f.from + f.to) / 2) }))
        : target?.kind === 'room'
          ? (['floor', 'ceiling'] as const).map((s) => ({ key: s, label: s === 'floor' ? 'Floor' : 'Ceiling', active: target.part === s, go: () => setSurface(s) }))
          : [];

  return (
    <div data-testid="materials-panel" className="flex min-h-0 flex-1 flex-col">
      <div className="mx-4 mb-3 mt-3 rounded-lg bg-field px-3 py-2.5">
        {target && floor ? (
          <>
            <div className="flex items-center gap-2.5">
              <Swatch material={findMaterial(doc.materials, targetMaterialId(doc, floor, target))} className="size-8 shrink-0" />
              <div className="min-w-0">
                <div data-testid="material-target" className="truncate font-medium">
                  {targetLabel(doc, floor, target)}
                </div>
                <div className="truncate text-xs text-muted">{findMaterial(doc.materials, targetMaterialId(doc, floor, target))?.name ?? 'Automatic'}</div>
              </div>
            </div>
            {parts.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {parts.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    data-testid={`material-part-${p.key}`}
                    aria-pressed={p.active}
                    onClick={p.go}
                    className={`rounded-md px-2 py-1 text-xs ${p.active ? 'bg-accent text-white' : 'bg-panel hover:bg-hover'}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : brush ? (
          <div className="flex items-center gap-2.5">
            <Swatch material={findMaterial(doc.materials, brush)} className="size-8 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 truncate font-medium">
                <PaintRoller size={13} /> {findMaterial(doc.materials, brush)?.name}
              </div>
              <div className="text-xs text-muted">Click surfaces in 3D to paint them</div>
            </div>
            <IconButton label="Stop painting" onClick={() => setBrush(null)}>
              <X size={15} />
            </IconButton>
          </div>
        ) : (
          <p className="text-muted">
            {in3D ? 'Pick a finish, then click walls, floors or furniture. Or drag a swatch onto a surface.' : 'Select a wall, room or item, then pick a finish.'}
          </p>
        )}
      </div>
      <MaterialGrid materials={doc.materials} value={target ? targetMaterialId(doc, floor, target) : (brush ?? undefined)} onPick={pick} />
      <div className="border-t border-line p-3">
        <NewFinish onCreated={pick} />
      </div>
    </div>
  );
}
