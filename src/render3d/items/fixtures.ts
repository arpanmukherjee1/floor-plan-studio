import type { Fixture } from '../../catalog/defs/types';
import { getCatalogItem } from '../../catalog/registry';
import { mountLift } from '../../objects/bounds';
import { objectLight } from '../../objects/glow';
import type { CustomObject, MaterialDef, PlacedItem } from '../../types/model';

export type { Fixture };

/**
 * Light a placed lamp gives off, or null for anything else: catalog lamps, and custom objects with glowing parts.
 * `pos` is item-local: add it to the item's transform with `itemElevation` (catalog/placement.ts) as the base height.
 */
export function getFixture(item: PlacedItem, customObjects: CustomObject[], materials: MaterialDef[]): Fixture | null {
  const { source } = item;
  if (source.kind === 'catalog') return getCatalogItem(source.catalogItemId)?.fixture ?? null;
  const object = source.kind === 'custom' && customObjects.find((o) => o.id === source.customObjectId);
  const light = object ? objectLight(object, materials, item.materialOverrides) : null;
  return light && object ? { ...light, pos: [light.pos[0], light.pos[1] + mountLift(object), light.pos[2]] } : null;
}
