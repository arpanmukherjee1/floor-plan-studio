import { getCatalog, getCatalogItem } from '../../catalog/registry';
import { itemDims } from '../../catalog/dims';
import { customObjectSize } from '../../objects/bounds';
import { reconcileRooms } from '../../geometry/reconcileRooms';
import { detectRooms } from '../../geometry/rooms';
import { newId } from '../../lib/id';
import { useProjectStore } from '../../state/projectStore';
import type { Floor, Id, ItemSource, MaterialDef, PlacedItem, Room, Vec2 } from '../../types/model';
import { HEX } from './define';

/** Finding things by the words and short ids Claude uses. Everything not found says what there is instead. */

export const project = () => useProjectStore.getState();
export const doc = () => project().doc;

export const round = (n: number): number => Math.round(n * 100) / 100;
export const pt = (p: Vec2): [number, number] => [round(p.x), round(p.y)];
export const degrees = (rad: number): number => Math.round((((rad * 180) / Math.PI) % 360 + 360) % 360);
export const radians = (deg: number): number => (deg * Math.PI) / 180;

/** Ids are long; eight characters tell things in one project apart. Built-in ids are words and stay whole. */
export const short = (id: Id): string => (/^[0-9a-f]{8}-/.test(id) ? id.slice(0, 8) : id);

export function find<T extends { id: Id }>(list: readonly T[], ref: string, what: string): T {
  const hits = list.filter((x) => x.id === ref || (ref.length >= 6 && x.id.startsWith(ref)));
  if (hits.length !== 1) throw new Error(`There is no ${what} with id "${ref}". Call read_project for the current ids.`);
  return hits[0];
}

export function floorBy(ref: string | undefined, activeId: Id): Floor {
  const { floors } = doc().building;
  if (!ref) return floors.find((f) => f.id === activeId) ?? floors[0];
  const floor = floors.find((f) => f.id === ref || short(f.id) === ref || f.name.toLowerCase() === ref.toLowerCase());
  if (!floor) throw new Error(`There is no storey "${ref}". Storeys: ${floors.map((f) => f.name).join(', ')}.`);
  return floor;
}

/** The storey as it is now, after earlier edits of the same call. */
export const fresh = (floor: Pick<Floor, 'id'>): Floor => doc().building.floors.find((f) => f.id === floor.id)!;

export function roomBy(floor: Floor, ref: string): Room {
  const wanted = ref.toLowerCase();
  const room = floor.rooms.find((r) => r.id === ref || short(r.id) === ref) ?? floor.rooms.find((r) => r.name.toLowerCase() === wanted);
  if (!room) throw new Error(`There is no room "${ref}". Rooms: ${floor.rooms.map((r) => r.name).join(', ') || 'none yet, draw walls that close first'}.`);
  return room;
}

/** Rooms follow the walls after a short pause; a tool that has just built walls needs them now. */
export function detectRoomsNow(floorId: Id): Floor {
  const floor = fresh({ id: floorId });
  project().setAutoRooms(floorId, reconcileRooms(floor.rooms, detectRooms(floor.walls)));
  return fresh(floor);
}

const closest = (wanted: string, names: string[]): string[] => {
  const words = wanted.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && w !== 'mat');
  return names.filter((n) => words.some((w) => n.toLowerCase().includes(w))).slice(0, 8);
};

/** A material by id or name, or a colour, which becomes a wall paint. */
export function materialId(ref: string): Id {
  const { materials } = doc();
  const wanted = ref.toLowerCase();
  const hit = materials.find((m) => m.id === ref) ?? materials.find((m) => m.name.toLowerCase() === wanted) ?? materials.find((m) => m.id.startsWith(ref) && ref.length >= 8);
  if (hit) return hit.id;
  if (HEX.test(ref)) return project().addMaterial(paintOf(ref));
  const near = closest(ref, materials.map((m) => m.id));
  throw new Error(`There is no material "${ref}".${near.length ? ` Close: ${near.join(', ')}.` : ''} Use find_catalog, a colour such as "#8fa08a", or make_material.`);
}

const paintOf = (color: string): MaterialDef => ({
  id: newId(),
  name: `Paint ${color.toLowerCase()}`,
  kind: 'pbr',
  category: 'paint',
  flatColor: color,
  pbr: { baseColor: color, roughness: 0.85, metalness: 0, textureSet: 'painted_plaster_wall', tileSize: 2, tint: true, normalScale: 0.6 },
});

export function sourceBy(ref: string): ItemSource {
  if (getCatalogItem(ref)) return { kind: 'catalog', catalogItemId: ref };
  const wanted = ref.toLowerCase();
  const custom = doc().customObjects.find((o) => o.id === ref || short(o.id) === ref || o.name.toLowerCase() === wanted);
  if (custom) return { kind: 'custom', customObjectId: custom.id };
  const asset = doc().uploadedAssets.find((a) => a.id === ref || short(a.id) === ref || a.name.toLowerCase() === wanted);
  if (asset) return { kind: 'uploaded', assetId: asset.id };
  const named = getCatalog().find((c) => c.name.toLowerCase() === wanted);
  if (named) return { kind: 'catalog', catalogItemId: named.id };
  const near = closest(ref, getCatalog().map((c) => c.id));
  throw new Error(`There is no item "${ref}".${near.length ? ` Close: ${near.join(', ')}.` : ''} Use find_catalog, or build it with make_object.`);
}

export function sourceRef({ source }: Pick<PlacedItem, 'source'>): string {
  if (source.kind === 'catalog') return source.catalogItemId;
  if (source.kind === 'custom') return doc().customObjects.find((o) => o.id === source.customObjectId)?.name ?? 'custom object';
  return doc().uploadedAssets.find((a) => a.id === source.assetId)?.name ?? 'uploaded model';
}

/** Width and depth on the plan, with the item's own size and scale. */
export function footprint(item: Pick<PlacedItem, 'source' | 'params' | 'transform'>): { w: number; d: number } {
  const { source, transform } = item;
  let size = { w: 0.5, d: 0.5 };
  if (source.kind === 'catalog') {
    const def = getCatalogItem(source.catalogItemId);
    if (def) size = itemDims(def, item);
  } else if (source.kind === 'custom') size = customObjectSize(doc().customObjects.find((o) => o.id === source.customObjectId));
  else size = doc().uploadedAssets.find((a) => a.id === source.assetId)?.footprint ?? size;
  return { w: size.w * transform.scale.x, d: size.d * transform.scale.z };
}

export function mountOf({ source }: Pick<PlacedItem, 'source'>): 'floor' | 'wall' | 'ceiling' | 'surface' {
  if (source.kind === 'catalog') return getCatalogItem(source.catalogItemId)?.mount ?? 'floor';
  if (source.kind === 'custom') return doc().customObjects.find((o) => o.id === source.customObjectId)?.mount ?? 'floor';
  return 'floor';
}
