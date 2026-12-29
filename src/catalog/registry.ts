import type { CatalogCategory, Id } from '../types/model';
import { CATALOG, type CatalogDef } from './defs';

const byId = new Map<string, CatalogDef>(CATALOG.map((c) => [c.id, c]));

export function getCatalog(): CatalogDef[] {
  return CATALOG;
}

export function getCatalogItem(id: Id): CatalogDef | undefined {
  return byId.get(id);
}

export function catalogFootprint(id: Id): { w: number; d: number } {
  return byId.get(id)?.build.footprint ?? { w: 0.5, d: 0.5 };
}

export const CATEGORY_LABELS: Record<CatalogCategory, string> = {
  seating: 'Seating',
  tables: 'Tables',
  beds: 'Beds',
  storage: 'Storage',
  kitchen: 'Kitchen',
  appliances: 'Appliances',
  bathroom: 'Bathroom',
  dining: 'Dining',
  office: 'Office',
  lighting: 'Lighting',
  outdoor: 'Outdoor',
  decor: 'Decor',
  structural: 'Structural',
  electronics: 'Electronics',
  garden: 'Garden',
};

export function catalogByCategory(): Array<{ category: CatalogCategory; items: CatalogDef[] }> {
  const map = new Map<CatalogCategory, CatalogDef[]>();
  for (const c of CATALOG) {
    const list = map.get(c.category) ?? [];
    list.push(c);
    map.set(c.category, list);
  }
  return [...map.entries()].map(([category, items]) => ({ category, items }));
}
