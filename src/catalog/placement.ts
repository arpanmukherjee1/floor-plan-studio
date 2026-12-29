import type { Floor, PlacedItem } from '../types/model';
import type { CatalogDef } from './defs/types';
import { itemDims } from './dims';
import { getCatalogItem } from './registry';

/** Room height the ceiling lamps are modelled for; taller or lower rooms shift them. */
const NOMINAL_CEILING = 2.7;

const defOf = (item: PlacedItem): CatalogDef | undefined =>
  item.source.kind === 'catalog' ? getCatalogItem(item.source.catalogItemId) : undefined;

/**
 * World height of an item's origin. transform.y = 0 means "where it belongs": on the floor, at its default
 * height on the wall, under this room's ceiling, or, for small things, on top of the furniture they were
 * dropped on. Any other y is added to that, except for small things, where it is the height itself.
 */
export function itemElevation(item: PlacedItem, floor: Pick<Floor, 'elevation' | 'height' | 'items'>): number {
  const def = defOf(item);
  const y = item.transform.position.y;
  if (def?.mount === 'ceiling') return floor.elevation + y + floor.height - NOMINAL_CEILING;
  if (def?.mount === 'surface' && y === 0) return floor.elevation + surfaceUnder(item, floor.items);
  return floor.elevation + y;
}

/** Height of the highest furniture top below the item's centre, 0 when it stands on the floor. */
export function surfaceUnder(item: PlacedItem, items: readonly PlacedItem[]): number {
  const { x, z } = item.transform.position;
  let height = 0;
  for (const other of items) {
    const def = other.id === item.id ? undefined : defOf(other);
    if (!def?.surfaceHeight || def.mount === 'surface') continue;
    const { position: p, rotationY, scale } = other.transform;
    // into the other item's own axes; plan rotation r is world rotation.y = -r
    const [dx, dz] = [x - p.x, z - p.z];
    const [c, s] = [Math.cos(rotationY), Math.sin(rotationY)];
    const { w, d } = itemDims(def, other);
    if (Math.abs(c * dx + s * dz) <= (w * scale.x) / 2 && Math.abs(-s * dx + c * dz) <= (d * scale.z) / 2)
      height = Math.max(height, p.y + def.surfaceHeight * scale.y);
  }
  return height;
}
