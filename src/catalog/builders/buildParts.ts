import type { BufferGeometry } from 'three';
import type { CatalogItemDef, PlacedItem } from '../../types/model';
import { itemDims } from '../dims';
import { bathroomBuilders } from './bathroom';
import { bedBuilders } from './beds';
import { decorBuilders } from './decor';
import { electronicsBuilders } from './electronics';
import { kitchenBuilders } from './kitchen';
import { industryBuilders } from './industry';
import { Kit, type Builder } from './kit';
import { lightingBuilders } from './lighting';
import { officeBuilders } from './office';
import { outdoorBuilders } from './outdoor';
import { placeBuilders } from './places';
import { seatingBuilders } from './seating';
import { sportBuilders } from './sport';
import { storageBuilders } from './storage';
import { structuralBuilders } from './structural';
import { tableBuilders } from './tables';

const BUILDERS: Record<string, Builder> = {
  ...seatingBuilders,
  ...tableBuilders,
  ...bedBuilders,
  ...storageBuilders,
  ...kitchenBuilders,
  ...bathroomBuilders,
  ...officeBuilders,
  ...electronicsBuilders,
  ...lightingBuilders,
  ...outdoorBuilders,
  ...decorBuilders,
  ...structuralBuilders,
  ...industryBuilders,
  ...sportBuilders,
  ...placeBuilders,
};

export const hasBuilder = (id: string): boolean => id in BUILDERS;

const MAX_CACHED = 400; // sizes tried while dragging a slider shouldn't pile up
const cache = new Map<string, Map<string, BufferGeometry>>();

function keyOf(def: CatalogItemDef, params: PlacedItem['params'] = {}): string {
  const { w, d } = itemDims(def, { params });
  return `${def.id}|${w}|${d}|${JSON.stringify(params)}`;
}

/** Whether buildParts() has its answer ready. */
export const hasParts = (def: CatalogItemDef, params?: PlacedItem['params']): boolean =>
  def.build.kind !== 'parametric' || !hasBuilder(def.build.builderId) || cache.has(keyOf(def, params));

/** Geometry of a generated item: material slot -> merged mesh. Shared between equal items; don't change it. */
export function buildParts(def: CatalogItemDef, params: PlacedItem['params'] = {}): Map<string, BufferGeometry> {
  if (def.build.kind !== 'parametric' || !hasBuilder(def.build.builderId)) return new Map();
  const { w, d } = itemDims(def, { params });
  const key = keyOf(def, params);
  let parts = cache.get(key);
  if (!parts) {
    const kit = new Kit();
    const num = (name: string, fallback: number) => (typeof params[name] === 'number' ? params[name] : fallback);
    BUILDERS[def.build.builderId](kit, { w, d, num });
    parts = kit.finish();
    if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
    cache.set(key, parts);
  }
  return parts;
}
