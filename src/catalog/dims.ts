import type { CatalogItemDef, PlacedItem } from '../types/model';

/** Effective footprint of a catalog item, honouring width/depth params. No three.js here: the plan uses it. */
export function itemDims(def: CatalogItemDef, item?: Pick<PlacedItem, 'params'>): { w: number; d: number } {
  const p = item?.params ?? {};
  return {
    w: typeof p.width === 'number' ? p.width : def.build.footprint.w,
    d: typeof p.depth === 'number' ? p.depth : def.build.footprint.d,
  };
}
