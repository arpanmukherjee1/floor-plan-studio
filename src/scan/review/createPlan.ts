import { catalogFootprint, getCatalogItem } from '../../catalog/registry';
import { DEFAULT_CEILING_MATERIAL_ID } from '../../catalog/materials';
import { insidePolygon } from '../convert/furniture';
import { newId } from '../../lib/id';
import { getRepository } from '../../persistence/repo';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { Floor, Id, PlacedItem, Vec2 } from '../../types/model';
import { writeScanFile } from '../files/writeScanFile';
import type { ScanReview } from '../scanStore';
import type { DraftItem, PlanDraft, RoomScan } from '../types';
import { layOutPreset } from '../../site/siteTools';
import { completeRooms } from './completeRooms';
import { draftRooms } from './draftOps';

/** Writes a reviewed scan into the project as one undo step, with the mesh kept as Floor.scan. */

export const SCAN_MIME = 'model/x-fpscan';
export type PlanTarget = 'replace' | 'new';

export interface PlanExtras {
  /** Lamps, curtains, rugs and such, which a scan does not contain. */
  complete: boolean;
  /** A garden, a facade and a roof around the building. */
  outdoors: boolean;
}

export const isEmptyFloor = (f: Floor | undefined): boolean => !f || (!f.walls.length && !f.items.length);

export async function createPlan({ scan, file, draft }: ScanReview, target: PlanTarget, extras: PlanExtras): Promise<Id> {
  const assetId = newId();
  const blob = draft.placement.scale === 1 ? file : await writeScanFile(scaleScan(scan, draft.placement.scale));
  await getRepository().putAssetBlob(assetId, blob);

  const store = useProjectStore.getState();
  store.beginHistoryGroup();
  try {
    const current = getFloor(store.doc, useViewStore.getState().activeFloorId)!;
    const floorId = target === 'new' ? store.addFloor() : current.id;
    if (target === 'replace') clearFloor(current);
    store.updateFloor(floorId, { height: draft.height });
    store.addUploadedAsset({ id: assetId, name: scan.name, mime: SCAN_MIME, byteSize: blob.size, addedAt: new Date().toISOString() });
    for (const p of draft.paints) if (draft.walls.some((w) => w.include && (w.leftMaterialId === p.id || w.rightMaterialId === p.id))) store.addMaterial(p);
    addWallsAndOpenings(floorId, draft);
    addRooms(floorId, draft);
    for (const item of draft.items) if (item.include) store.addItem(floorId, placeItem(item));
    if (extras.complete) {
      const floor = getFloor(useProjectStore.getState().doc, floorId)!;
      for (const item of completeRooms(floor, floor.rooms)) store.addItem(floorId, item);
    }
    if (extras.outdoors) layOutPreset('modern');
    const { offset, rotation } = draft.placement;
    store.setFloorScan(floorId, { assetId, offset, rotationY: rotation, visible: false, opacity: 0.6 });
    if (scan.north) store.updateSite({ northDeg: northOnPlan(scan.north, rotation) });
    useSelectionStore.getState().clearSelection();
    useViewStore.getState().setActiveFloor(floorId);
    return floorId;
  } finally {
    useProjectStore.getState().endHistoryGroup();
  }
}

function clearFloor(f: Floor): void {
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
      const { kind, offset, width, height, sillHeight } = o;
      s.addOpening(floorId, { kind, hostWallId: id, offset, width, height, sillHeight });
    }
  }
}

/** Added as automatic rooms, so they keep following the walls; the names come from what stands in them. */
function addRooms(floorId: Id, draft: PlanDraft): void {
  const s = useProjectStore.getState();
  const names = new Map<string, number>();
  for (const { boundary, area } of draftRooms(draft).sort((a, b) => b.area - a.area)) {
    const inside = draft.items.filter((i) => i.include && insidePolygon(i.center, boundary)).map((i) => i.catalogItemId);
    const name = roomName(inside);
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

/** Clockwise from plan -Y, as Site.northDeg. */
export function northOnPlan([x, z]: [number, number], rotation: number): number {
  const px = x * Math.cos(rotation) - z * Math.sin(rotation);
  const py = x * Math.sin(rotation) + z * Math.cos(rotation);
  return Math.round(((Math.atan2(px, -py) * 180) / Math.PI + 360) % 360);
}

export function scaleScan(scan: RoomScan, k: number): RoomScan {
  return {
    ...scan,
    mesh: { ...scan.mesh, positions: scan.mesh.positions.map((v) => v * k) },
    sightLines: scan.sightLines?.map((v) => v * k),
    path: scan.path.map(([x, z]) => [x * k, z * k]),
    markers: scan.markers.map((m) => ({ ...m, position: [m.position[0] * k, m.position[1] * k, m.position[2] * k] })),
  };
}

