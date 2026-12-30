import { catalogFootprint, getCatalogItem } from '../../catalog/registry';
import { DEFAULT_CEILING_MATERIAL_ID } from '../../catalog/materials';
import { getFloor, useProjectStore } from '../../state/projectStore';
import type { Floor, Id, PlacedItem, Vec2 } from '../../types/model';
import { insidePolygon } from '../convert/furniture';
import type { DraftItem, PlanDraft } from '../types';
import { completeRooms } from './completeRooms';
import { draftRooms } from './draftOps';

/** Writes a corrected draft into the project, for scans and imported drawings. Callers group the history. */

export const isEmptyFloor = (f: Floor | undefined): boolean => !f || (!f.walls.length && !f.items.length);

/** Walls, openings, rooms and furniture of a draft onto an empty storey. `nameOf`: a room's name, where it is known. */
export function writeDraft(floorId: Id, draft: PlanDraft, nameOf?: (outline: Vec2[]) => string | undefined): void {
  const store = useProjectStore.getState();
  store.updateFloor(floorId, { height: draft.height });
  for (const p of draft.paints) if (draft.walls.some((w) => w.include && (w.leftMaterialId === p.id || w.rightMaterialId === p.id))) store.addMaterial(p);
  addWallsAndOpenings(floorId, draft);
  addRooms(floorId, draft, nameOf);
  for (const item of draft.items) if (item.include) store.addItem(floorId, placeItem(item));
}

/** Lamps, curtains, rugs and the like for the rooms of a storey. */
export function finishRooms(floorId: Id): void {
  const floor = getFloor(useProjectStore.getState().doc, floorId)!;
  for (const item of completeRooms(floor, floor.rooms)) useProjectStore.getState().addItem(floorId, item);
}

export function clearFloor(f: Floor): void {
  const s = useProjectStore.getState();
  s.removeWalls(f.id, f.walls.map((w) => w.id));
  s.removeRooms(f.id, f.rooms.map((r) => r.id));
  s.removeItems(f.id, f.items.map((i) => i.id));
  if (f.scan) s.removeUploadedAsset(f.scan.assetId); // its data stays stored, so undo still works
}

function addWallsAndOpenings(floorId: Id, draft: PlanDraft): void {
  const s = useProjectStore.getState();
  for (const w of draft.walls) {
    if (!w.include) continue;
    const id = s.addWall(floorId, { start: w.start, end: w.end, thickness: w.thickness, height: draft.height });
    if (w.leftMaterialId || w.rightMaterialId)
      s.updateWall(floorId, id, { leftMaterialId: w.leftMaterialId, rightMaterialId: w.rightMaterialId });
    for (const o of draft.openings) {
      if (!o.include || o.wallId !== w.id) continue;
      const { kind, offset, width, height, sillHeight, flipHinge, flipFacing } = o;
      s.addOpening(floorId, { kind, hostWallId: id, offset, width, height, sillHeight, ...(flipHinge && { flipHinge }), ...(flipFacing && { flipFacing }) });
    }
  }
}

/** Added as automatic rooms, so they keep following the walls; the names come from what stands in them. */
function addRooms(floorId: Id, draft: PlanDraft, nameOf?: (outline: Vec2[]) => string | undefined): void {
  const s = useProjectStore.getState();
  const names = new Map<string, number>();
  for (const { boundary, area } of draftRooms(draft).sort((a, b) => b.area - a.area)) {
    const inside = draft.items.filter((i) => i.include && insidePolygon(i.center, boundary)).map((i) => i.catalogItemId);
    const name = nameOf?.(boundary) ?? roomName(inside);
    const n = (names.get(name) ?? 0) + 1;
    names.set(name, n);
    s.addRoom(floorId, {
      name: n > 1 || name === 'Room' ? `${name} ${n}` : name,
      boundary,
      areaSqm: Math.abs(polygonArea(boundary)),
      floorMaterialId: draft.roomFloors.find((r) => insidePolygon(r.at, boundary))?.materialId ?? draft.floorMaterialId,
      ceilingMaterialId: DEFAULT_CEILING_MATERIAL_ID,
      auto: true,
    });
  }
}

const ROOM_BY_ITEM: [RegExp, string][] = [
  [/^bed/, 'Bedroom'],
  [/^(toilet|bathtub|shower)/, 'Bathroom'],
  [/^(stove|fridge|kitchen)/, 'Kitchen'],
  [/^(sofa|tv)/, 'Living room'],
  [/^dining\.table/, 'Dining room'],
  [/^(desk|office)/, 'Study'],
];

export const roomName = (items: Id[]): string => ROOM_BY_ITEM.find(([test]) => items.some((i) => test.test(i)))?.[1] ?? 'Room';

const polygonArea = (p: Vec2[]) => p.reduce((a, v, i) => a + v.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * v.y, 0) / 2;

/** Catalog item at the measured spot, sized through its own parameters or, within reason, by scaling. */
function placeItem(i: DraftItem): Omit<PlacedItem, 'id'> {
  const def = getCatalogItem(i.catalogItemId);
  const params: Record<string, number> = {};
  const specs = def?.build.kind === 'parametric' ? def.build.params : [];
  const fit = (key: 'width' | 'depth', measured: number, standard: number): number => {
    const spec = specs.find((p) => p.key === key);
    if (spec) {
      params[key] = Math.round(Math.min(spec.max ?? Infinity, Math.max(spec.min ?? 0, measured)) * 20) / 20;
      return 1;
    }
    return Math.min(1.15, Math.max(0.85, measured / standard));
  };
  const foot = catalogFootprint(i.catalogItemId);
  const x = fit('width', i.size.w, foot.w);
  const z = fit('depth', i.size.d, foot.d);
  return {
    source: { kind: 'catalog', catalogItemId: i.catalogItemId },
    transform: { position: { x: i.center.x, y: 0, z: i.center.y }, rotationY: i.rotation, scale: { x, y: 1, z } },
    ...(Object.keys(params).length ? { params } : {}),
    ...(i.finish ? { materialOverrides: i.finish } : {}),
  };
}
