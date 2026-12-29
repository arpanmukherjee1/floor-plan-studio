import { getCatalogItem } from '../../catalog/registry';
import { faceAt, facesOfRoom, finishOf, paintFace, wallFaces, type WallFace } from '../../geometry/wallFinishes';
import { useProjectStore, type ProjectDoc } from '../../state/projectStore';
import type { CustomObject, EntityRef, Floor, Id, PlacedItem, Room, Wall } from '../../types/model';
import type { Surface } from './editStore';

/**
 * What a material can be applied to, and how. Used by the materials browser, the properties panel,
 * the 3D brush and swatch drag-and-drop, so all of them write the document the same way.
 */
export type FinishTarget =
  | { kind: 'wall'; id: Id; side: 'left' | 'right'; along: number | null }
  | { kind: 'room'; id: Id; part: 'floor' | 'ceiling' }
  | { kind: 'item'; id: Id; slot: string }
  | { kind: 'opening'; id: Id }
  | { kind: 'zone'; id: Id }
  | { kind: 'fence'; id: Id };

export interface MaterialSlot {
  key: string;
  label: string;
  materialId: Id | undefined;
}

const title = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_.]/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Every part of an item that can take a finish, with the material it shows now. */
export function itemSlots(item: PlacedItem, customObjects: CustomObject[]): MaterialSlot[] {
  const over = item.materialOverrides ?? {};
  const src = item.source;
  if (src.kind === 'catalog') {
    const defaults = getCatalogItem(src.catalogItemId)?.defaultMaterials ?? {};
    return Object.keys(defaults).map((key) => ({ key, label: title(key), materialId: over[key] ?? defaults[key] }));
  }
  if (src.kind === 'custom') {
    const parts = customObjects.find((o) => o.id === src.customObjectId)?.parts ?? [];
    return parts.filter((p) => !p.hidden).map((p) => ({ key: p.id, label: p.name, materialId: over[p.id] ?? p.materialId }));
  }
  return [];
}

/**
 * The rows for refinishing an item as a whole. Parts of a custom object that were built in the same finish
 * change together ("Leg, Armrest and 4 more"); the materials tab still offers every part on its own.
 */
export function finishRows(item: PlacedItem, customObjects: CustomObject[]): (Omit<MaterialSlot, 'key'> & { keys: string[] })[] {
  const slots = itemSlots(item, customObjects);
  const { source } = item;
  const parts = source.kind === 'custom' ? customObjects.find((o) => o.id === source.customObjectId)?.parts : undefined;
  if (!parts) return slots.map(({ key, ...s }) => ({ ...s, keys: [key] }));
  const built = new Map(parts.map((p) => [p.id, p.materialId]));
  const rows = new Map<Id | undefined, MaterialSlot[]>();
  for (const s of slots) rows.set(built.get(s.key), [...(rows.get(built.get(s.key)) ?? []), s]);
  return [...rows.values()].map((g) => ({
    keys: g.map((s) => s.key),
    label: g.length > 3 ? `${g[0].label}, ${g[1].label} and ${g.length - 2} more` : g.map((s) => s.label).join(', '),
    materialId: g[0].materialId,
  }));
}

/** The target meant by a selection. Rooms default to the floor, walls to the left side, items to their first slot. */
export function finishTarget(ref: EntityRef | null | undefined, surface: Surface | null, along: number | null, floor: Floor | undefined, customObjects: CustomObject[]): FinishTarget | null {
  if (!ref) return null;
  switch (ref.type) {
    case 'wall':
      return { kind: 'wall', id: ref.id, side: surface === 'right' ? 'right' : 'left', along };
    case 'room':
      return { kind: 'room', id: ref.id, part: surface === 'ceiling' ? 'ceiling' : 'floor' };
    case 'item': {
      const item = floor?.items.find((i) => i.id === ref.id);
      const slot = item && itemSlots(item, customObjects)[0];
      return slot ? { kind: 'item', id: ref.id, slot: slot.key } : null;
    }
    case 'opening':
    case 'zone':
    case 'fence':
      return { kind: ref.type, id: ref.id };
    default:
      return null;
  }
}

const targetFace = (floor: Floor | undefined, t: Extract<FinishTarget, { kind: 'wall' }>): WallFace | undefined => {
  const wall = floor?.walls.find((w) => w.id === t.id);
  return wall && faceAt(wallFaces(floor!, wall), t.side, t.along);
};

/** Paint wall faces in one undo step. */
export function paintFaces(floorId: Id, faces: WallFace[], materialId: Id): void {
  const ps = useProjectStore.getState();
  const nested = ps.grouping;
  if (!nested) ps.beginHistoryGroup();
  for (const face of faces) {
    const wall = useProjectStore.getState().doc.building.floors.find((f) => f.id === floorId)?.walls.find((w) => w.id === face.wallId);
    if (wall) ps.updateWall(floorId, wall.id, paintFace(wall, face, materialId));
  }
  if (!nested) ps.endHistoryGroup();
}

export const paintRoomWalls = (floor: Floor, room: Room, materialId: Id): void => paintFaces(floor.id, facesOfRoom(floor, room), materialId);

/** Write a finish into the document (one undo step). */
export function applyFinish(floorId: Id, target: FinishTarget, materialId: Id): void {
  const ps = useProjectStore.getState();
  switch (target.kind) {
    case 'wall': {
      const face = targetFace(ps.doc.building.floors.find((f) => f.id === floorId), target);
      return face && paintFaces(floorId, [face], materialId);
    }
    case 'room':
      return ps.updateRoom(floorId, target.id, target.part === 'floor' ? { floorMaterialId: materialId } : { ceilingMaterialId: materialId });
    case 'opening':
      return ps.updateOpening(floorId, target.id, { materialId });
    case 'zone':
      return ps.updateZone(target.id, { materialId });
    case 'fence':
      return ps.updateFence(target.id, { materialId });
    case 'item': {
      const item = ps.doc.building.floors.find((f) => f.id === floorId)?.items.find((i) => i.id === target.id);
      if (item) ps.updateItem(floorId, item.id, { materialOverrides: { ...item.materialOverrides, [target.slot]: materialId } });
    }
  }
}

/** The material a target shows now; undefined means it follows the automatic default. */
export function targetMaterialId(doc: ProjectDoc, floor: Floor | undefined, t: FinishTarget): Id | undefined {
  switch (t.kind) {
    case 'wall': {
      const w = floor?.walls.find((x) => x.id === t.id);
      const face = targetFace(floor, t);
      return w && face && finishOf(w, face);
    }
    case 'room': {
      const r = floor?.rooms.find((x) => x.id === t.id);
      return t.part === 'floor' ? r?.floorMaterialId : r?.ceilingMaterialId;
    }
    case 'opening':
      return floor?.openings.find((x) => x.id === t.id)?.materialId;
    case 'zone':
      return doc.site.zones.find((x) => x.id === t.id)?.materialId;
    case 'fence':
      return doc.site.fences.find((x) => x.id === t.id)?.materialId;
    case 'item': {
      const item = floor?.items.find((x) => x.id === t.id);
      return item && itemSlots(item, doc.customObjects).find((s) => s.key === t.slot)?.materialId;
    }
  }
}

export interface NamedFace extends WallFace {
  /** Stable within the wall: "left", "right", then "left-1", "right-1"… for further stretches. */
  key: string;
  label: string;
}

/** The faces of a wall, named by what they look at: a room, or outdoors. */
export function namedFaces(floor: Floor, wall: Wall): NamedFace[] {
  const faces = wallFaces(floor, wall);
  const name = (f: WallFace) => f.room?.name ?? 'Outside';
  return faces.map((f, i) => {
    const nth = faces.slice(0, i).filter((o) => o.side === f.side).length;
    const twins = faces.filter((o) => name(o) === name(f));
    const label = twins.length > 1 ? `${name(f)} ${String.fromCharCode(65 + twins.indexOf(f))}` : name(f);
    return { ...f, key: nth ? `${f.side}-${nth}` : f.side, label };
  });
}

/** The named face that the edit store points at. */
export const activeFace = (faces: NamedFace[], surface: Surface | null, along: number | null): NamedFace | undefined =>
  faceAt(faces, surface === 'right' ? 'right' : 'left', along) as NamedFace | undefined;

/** Short name shown above the swatches: "Room 1 · Floor". */
export function targetLabel(doc: ProjectDoc, floor: Floor | undefined, t: FinishTarget): string {
  switch (t.kind) {
    case 'wall': {
      const w = floor?.walls.find((x) => x.id === t.id);
      const face = w && floor && activeFace(namedFaces(floor, w), t.side, t.along);
      return face ? `Wall · ${face.label}` : 'Wall';
    }
    case 'room':
      return `${floor?.rooms.find((r) => r.id === t.id)?.name ?? 'Room'} · ${title(t.part)}`;
    case 'opening':
      return title(floor?.openings.find((o) => o.id === t.id)?.kind ?? 'opening');
    case 'zone':
      return doc.site.zones.find((z) => z.id === t.id)?.name ?? 'Garden area';
    case 'fence':
      return 'Fence';
    case 'item': {
      const item = floor?.items.find((i) => i.id === t.id);
      if (!item) return 'Item';
      const slot = itemSlots(item, doc.customObjects).find((s) => s.key === t.slot);
      return `${itemName(doc, item)} · ${slot?.label ?? 'Body'}`;
    }
  }
}

export function itemName(doc: ProjectDoc, item: PlacedItem): string {
  if (item.name) return item.name;
  const src = item.source;
  if (src.kind === 'catalog') return getCatalogItem(src.catalogItemId)?.name ?? 'Item';
  if (src.kind === 'custom') return doc.customObjects.find((o) => o.id === src.customObjectId)?.name ?? 'Custom object';
  return doc.uploadedAssets.find((a) => a.id === src.assetId)?.name ?? 'Uploaded model';
}
