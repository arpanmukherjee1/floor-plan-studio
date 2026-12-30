import { NOMINAL_CEILING, surfaceHeightAt } from '../objects/bounds';
import { ceilingAt } from '../geometry/roomHeight';
import type { CustomObject, Floor, PlacedItem, Transform } from '../types/model';
import type { CatalogDef } from './defs/types';
import { itemDims } from './dims';
import { getCatalogItem } from './registry';

const defOf = (item: PlacedItem): CatalogDef | undefined =>
  item.source.kind === 'catalog' ? getCatalogItem(item.source.catalogItemId) : undefined;
const customOf = (item: PlacedItem, objects: readonly CustomObject[]): CustomObject | undefined => {
  const { source } = item;
  return source.kind === 'custom' ? objects.find((o) => o.id === source.customObjectId) : undefined;
};

/**
 * World height of an item's origin. transform.y = 0 means "where it belongs": on the floor, at its default
 * height on the wall, under this room's ceiling, or, for small things, on top of the furniture they were
 * dropped on. Any other y is added to that, except for small things, where it is the height itself.
 */
export function itemElevation(item: PlacedItem, floor: Pick<Floor, 'elevation' | 'height' | 'items'> & Partial<Pick<Floor, 'walls' | 'rooms'>>, customObjects: readonly CustomObject[]): number {
  const mount = (defOf(item) ?? customOf(item, customObjects))?.mount;
  const y = item.transform.position.y;
  if (mount === 'ceiling') return floor.elevation + y + ceilingAt(floor, { x: item.transform.position.x, y: item.transform.position.z }) - NOMINAL_CEILING;
  if (mount === 'surface' && y === 0) return floor.elevation + surfaceUnder(item, floor.items, customObjects);
  return floor.elevation + y;
}

/** Height of the highest furniture top below the item's centre, 0 when it stands on the floor. */
export const surfaceUnder = (item: PlacedItem, items: readonly PlacedItem[], customObjects: readonly CustomObject[]): number => support(item, items, customObjects)?.height ?? 0;

/** The piece of furniture an item's centre is over, and how high its top is. */
function support(item: PlacedItem, items: readonly PlacedItem[], customObjects: readonly CustomObject[]): { carrier: PlacedItem; height: number } | undefined {
  const { x, z } = item.transform.position;
  let best: { carrier: PlacedItem; height: number } | undefined;
  const offer = (carrier: PlacedItem, height: number) => {
    if (height > (best?.height ?? 0)) best = { carrier, height };
  };
  for (const other of items) {
    if (other.id === item.id) continue;
    const { position: p, rotationY, scale } = other.transform;
    // into the other item's own axes; plan rotation r is world rotation.y = -r
    const [dx, dz] = [x - p.x, z - p.z];
    const [c, s] = [Math.cos(rotationY), Math.sin(rotationY)];
    const [lx, lz] = [(c * dx + s * dz) / scale.x, (-s * dx + c * dz) / scale.z];
    const custom = customOf(other, customObjects);
    if (custom && (custom.mount ?? 'floor') === 'floor') {
      const top = surfaceHeightAt(custom, lx, lz);
      if (top) offer(other, p.y + top * scale.y);
      continue;
    }
    const def = defOf(other);
    if (!def?.surfaceHeight || def.mount === 'surface') continue;
    const { w, d } = itemDims(def, other);
    if (Math.abs(lx) <= w / 2 && Math.abs(lz) <= d / 2) offer(other, p.y + def.surfaceHeight * scale.y);
  }
  return best;
}

/** Small things that stand on an item: the vase on the table, the lamp on the nightstand. */
export const ridersOf = (item: PlacedItem, items: readonly PlacedItem[], customObjects: readonly CustomObject[]): PlacedItem[] =>
  items.filter((o) => (defOf(o) ?? customOf(o, customObjects))?.mount === 'surface' && !o.locked && support(o, items, customObjects)?.carrier.id === item.id);

/** Where a rider ends up when what it stands on goes from one place to another. */
export function carried(rider: Transform, from: Transform, to: Transform): Transform {
  const turn = to.rotationY - from.rotationY;
  const [dx, dz] = [rider.position.x - from.position.x, rider.position.z - from.position.z];
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return {
    ...rider,
    position: { x: to.position.x + dx * c - dz * s, y: rider.position.y, z: to.position.z + dx * s + dz * c },
    rotationY: rider.rotationY + turn,
  };
}
