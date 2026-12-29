import { getCatalog, getCatalogItem } from '../../catalog/registry';
import type { Id } from '../../types/model';

/** Matches a measured box to the catalog item it most resembles. */

export interface MeasuredBox {
  /** Longer and shorter side of the footprint, and the height, in metres. */
  long: number;
  short: number;
  height: number;
  /** Height of the main surface (seat, mattress, table top). Equal to `height` for plain boxes. */
  surface: number;
  /** 0 = legs only, 1 = closed sides. */
  solidity: number;
  againstWall: boolean;
}

interface Shape {
  /** [min, max] of the longer side, shorter side and height. */
  long: [number, number];
  short: [number, number];
  height: [number, number];
  /** Is the front (item width) along the longer side? */
  wide: boolean;
  solid?: boolean;
  /** Height of seat or mattress, for items with a back. */
  surface?: [number, number];
  /** Usually stands against a wall. */
  wall?: boolean;
  /** Open at the top, so the main surface may be well below the rim. */
  hollow?: boolean;
}

/** Real-life size ranges. Items missing here are never suggested, but can be picked in the review. */
const SHAPES: Record<Id, Shape> = {
  'sofa.3seat': { long: [1.8, 2.8], short: [0.8, 1.1], height: [0.65, 1.0], surface: [0.35, 0.55], wide: true, solid: true },
  'sofa.2seat': { long: [1.3, 1.8], short: [0.75, 1.05], height: [0.65, 1.0], surface: [0.35, 0.55], wide: true, solid: true },
  armchair: { long: [0.7, 1.05], short: [0.65, 1.0], height: [0.65, 1.1], surface: [0.35, 0.55], wide: true, solid: true },
  ottoman: { long: [0.4, 0.9], short: [0.4, 0.9], height: [0.3, 0.5], wide: true, solid: true },
  'coffee.table': { long: [0.7, 1.5], short: [0.45, 0.9], height: [0.3, 0.52], wide: true, solid: false },
  'side.table': { long: [0.35, 0.65], short: [0.3, 0.6], height: [0.4, 0.65], wide: true, solid: false },
  'console.table': { long: [0.9, 1.6], short: [0.25, 0.45], height: [0.7, 0.95], wide: true, solid: false, wall: true },
  'dining.table': { long: [1.1, 2.6], short: [0.75, 1.15], height: [0.68, 0.8], wide: true, solid: false },
  'dining.chair': { long: [0.4, 0.6], short: [0.38, 0.55], height: [0.75, 1.05], surface: [0.4, 0.52], wide: false, solid: false },
  'bed.double': { long: [1.85, 2.25], short: [1.3, 2.05], height: [0.4, 1.3], surface: [0.35, 0.75], wide: false, solid: true },
  'bed.single': { long: [1.8, 2.2], short: [0.75, 1.25], height: [0.4, 1.2], surface: [0.35, 0.75], wide: false, solid: true },
  nightstand: { long: [0.35, 0.6], short: [0.3, 0.5], height: [0.4, 0.7], wide: true, solid: true, wall: true },
  wardrobe: { long: [0.8, 2.6], short: [0.5, 0.75], height: [1.75, 2.5], wide: true, solid: true, wall: true },
  'tv.unit': { long: [1.1, 2.4], short: [0.3, 0.5], height: [0.3, 0.65], wide: true, solid: true, wall: true },
  bookshelf: { long: [0.6, 1.3], short: [0.22, 0.42], height: [1.2, 2.3], wide: true, solid: true, wall: true },
  dresser: { long: [0.8, 1.6], short: [0.4, 0.55], height: [0.7, 1.15], wide: true, solid: true, wall: true },
  'kitchen.counter': { long: [0.6, 4], short: [0.55, 0.68], height: [0.84, 0.98], wide: true, solid: true, wall: true },
  'kitchen.island': { long: [1.2, 2.6], short: [0.7, 1.2], height: [0.85, 1.0], wide: true, solid: true },
  fridge: { long: [0.55, 0.95], short: [0.55, 0.8], height: [1.4, 2.05], wide: false, solid: true, wall: true },
  toilet: { long: [0.6, 0.78], short: [0.34, 0.45], height: [0.7, 1.0], surface: [0.38, 0.5], wide: false, solid: true, wall: true },
  bathtub: { long: [1.4, 1.9], short: [0.65, 0.9], height: [0.45, 0.65], wide: true, solid: true, wall: true, hollow: true },
  desk: { long: [0.95, 1.8], short: [0.5, 0.8], height: [0.68, 0.8], wide: true, solid: false, wall: true },
  'office.chair': { long: [0.5, 0.75], short: [0.5, 0.7], height: [0.8, 1.25], surface: [0.42, 0.58], wide: true, solid: false },
  'floor.lamp': { long: [0.2, 0.55], short: [0.2, 0.55], height: [1.3, 1.95], wide: true, solid: false },
  plant: { long: [0.3, 0.9], short: [0.3, 0.9], height: [0.6, 1.7], wide: true },
};

export interface CatalogMatch {
  id: Id;
  /** Is the item's front along the longer side of the box? */
  wide: boolean;
  /** 0..1 */
  fit: number;
}

export function matchCatalog(box: MeasuredBox, hint = ''): CatalogMatch | null {
  let best: CatalogMatch | null = null;
  let least = Infinity;
  const hints = hint.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  for (const def of getCatalog()) {
    const s = SHAPES[def.id];
    if (!s) continue;
    let cost = outside(box.long, s.long) * 1.2 + outside(box.short, s.short) * 1.2 + outside(box.height, s.height) * 1.5;
    if (s.surface) cost += outside(box.surface, s.surface) + (box.height - box.surface < 0.12 && !def.id.startsWith('bed') ? 0.35 : 0);
    else if (!s.hollow && box.height - box.surface > 0.2) cost += 0.35; // a back or headboard this item does not have
    if (s.solid !== undefined) cost += 0.5 * Math.max(0, s.solid ? 0.55 - box.solidity : box.solidity - 0.55);
    if (s.wall) cost += box.againstWall ? -0.03 : 0.25; // the bonus settles ties
    if (hints.some((h) => def.name.toLowerCase().includes(h) || def.id.includes(h))) cost = cost * 0.4 - 0.1;
    if (cost >= least) continue;
    least = cost;
    best = { id: def.id, wide: s.wide, fit: Math.exp(-2 * Math.max(0, cost)) };
  }
  return best;
}

/** 0 inside the range, then the relative miss, e.g. 0.2 = 20 % too large. */
function outside(v: number, [min, max]: [number, number]): number {
  return v < min ? min / Math.max(v, 0.05) - 1 : v > max ? v / max - 1 : 0;
}

/** Items the review offers when the guess is wrong. */
export function furnitureChoices(): { id: Id; name: string }[] {
  return getCatalog()
    .filter((c) => c.category !== 'structural' && c.id !== 'rug')
    .map((c) => ({ id: c.id, name: c.name }));
}

export const itemName = (id: Id): string => getCatalogItem(id)?.name ?? 'Item';
