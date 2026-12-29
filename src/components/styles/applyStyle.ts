import { findMaterial } from '../../catalog/materials';
import { getCatalogItem } from '../../catalog/registry';
import { pointInPolygon } from '../../geometry/roomFaces';
import { facesOfRoom } from '../../geometry/wallFinishes';
import { paintFaces } from '../../render3d/edit/finishes';
import { useProjectStore } from '../../state/projectStore';
import type { Floor, Id, MaterialDef, Opening, PlacedItem, Room } from '../../types/model';
import type { DesignStyle } from './designStyles';

const WET_ROOM = /bath|kitchen|toilet|wc|laundry|utility|shower/i;
const SECOND_FABRIC = new Set(['beds', 'decor']); // bedding, rugs and cushions contrast with the sofa

/** New finishes for an item: each slot is swapped for the style's material of the same family. */
export function styledOverrides(item: PlacedItem, style: DesignStyle, materials: MaterialDef[]): Record<string, Id> | null {
  if (item.source.kind !== 'catalog') return null;
  const def = getCatalogItem(item.source.catalogItemId);
  if (!def?.defaultMaterials) return null;
  const out: Record<string, Id> = { ...item.materialOverrides };
  for (const [slot, id] of Object.entries(def.defaultMaterials)) {
    if (id === 'mat.fabric.white') continue; // bed linen and curtains stay plain whatever the sofa wears
    const family = findMaterial(materials, id)?.category;
    const choices = family && style.furniture[family];
    if (!choices?.length) continue; // glass, ceramics, plants keep their own look
    out[slot] = choices[SECOND_FABRIC.has(def.category) ? choices.length - 1 : 0];
  }
  return out;
}

/** Restyle one room, or the whole floor when no room is given. One undo step. */
export function applyStyle(style: DesignStyle, floor: Floor, room?: Room): void {
  const ps = useProjectStore.getState();
  const rooms = room ? [room] : floor.rooms;
  const faces = rooms.flatMap((r) => facesOfRoom(floor, r));
  /** Joinery is restyled where it stands in one of the walls' stretches that belong to the room. */
  const inRoom = (o: Opening) => faces.some((f) => f.wallId === o.hostWallId && o.offset > f.from && o.offset < f.to);

  ps.beginHistoryGroup();
  for (const r of rooms)
    ps.updateRoom(floor.id, r.id, { floorMaterialId: WET_ROOM.test(r.name) ? style.wetFloor : style.floor, ceilingMaterialId: style.ceiling });
  paintFaces(floor.id, faces, style.wall);
  for (const o of floor.openings) if (!room || inRoom(o)) ps.updateOpening(floor.id, o.id, { materialId: style.joinery });
  for (const item of floor.items) {
    const at = { x: item.transform.position.x, y: item.transform.position.z };
    if (room && !pointInPolygon(at, room.boundary)) continue;
    const materialOverrides = styledOverrides(item, style, ps.doc.materials);
    if (materialOverrides) ps.updateItem(floor.id, item.id, { materialOverrides });
  }
  ps.endHistoryGroup();
}
