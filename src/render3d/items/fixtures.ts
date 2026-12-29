import { getCatalogItem } from '../../catalog/registry';
import type { Fixture } from '../../catalog/defs/types';

export type { Fixture };

/**
 * Light a catalog lamp gives off, or null for anything else. `pos` is item-local: add it to the item's
 * transform with `itemElevation` (catalog/placement.ts) as the base height. Rendered by render3d/lighting.
 */
export function getFixture(catalogId: string): Fixture | null {
  return getCatalogItem(catalogId)?.fixture ?? null;
}
