import { NOMINAL_CEILING, surfaceHeightAt } from '../objects/bounds';
import type { CustomObject, Floor, PlacedItem } from '../types/model';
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
export function itemElevation(item: PlacedItem, floor: Pick<Floor, 'elevation' | 'height' | 'items'>, customObjects: readonly CustomObject[]): number {
  const mount = (defOf(item) ?? customOf(item, customObjects))?.mount;
  const y = item.transform.position.y;
  if (mount === 'ceiling') return floor.elevation + y + floor.height - NOMINAL_CEILING;
  if (mount === 'surface' && y === 0) return floor.elevation + surfaceUnder(item, floor.items, customObjects);
  return floor.elevation + y;
}

/** Height of the highest furniture top below the item's centre, 0 when it stands on the floor. */
export function surfaceUnder(item: PlacedItem, items: readonly PlacedItem[], customObjects: readonly CustomObject[]): number {
  const { x, z } = item.transform.position;
  let height = 0;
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
      if (top) height = Math.max(height, p.y + top * scale.y);
      continue;
    }
    const def = defOf(other);
    if (!def?.surfaceHeight || def.mount === 'surface') continue;
    const { w, d } = itemDims(def, other);
    if (Math.abs(lx) <= w / 2 && Math.abs(lz) <= d / 2) height = Math.max(height, p.y + def.surfaceHeight * scale.y);
  }
  return height;
}
