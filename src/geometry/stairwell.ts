import { itemDims } from '../catalog/dims';
import { getCatalogItem } from '../catalog/registry';
import type { Building, Floor, PlacedItem, Vec2 } from '../types/model';
import { pointInPolygon } from './roomFaces';
import { rotate } from './vec';

/** Stairs that reach the next storey need a hole in the ceiling above them. Plan outlines, one per staircase. */

export const isStairs = (item: Pick<PlacedItem, 'source'>): boolean =>
  item.source.kind === 'catalog' && item.source.catalogItemId.startsWith('stairs');

const LANDING = 0.02; // clearance round the flight
const HEADROOM = 0.35; // the lowest part of the flight can stay under the ceiling, as a share of its length

export function stairwells({ items, height }: Pick<Floor, 'items' | 'height'>): Vec2[][] {
  return items.filter(isStairs).flatMap((item) => {
    const def = item.source.kind === 'catalog' ? getCatalogItem(item.source.catalogItemId) : undefined;
    if (def?.build.kind !== 'parametric') return [];
    const { position: p, rotationY, scale } = item.transform;
    const rise = Number(item.params?.rise ?? def.build.params.find((s) => s.key === 'rise')?.default) * scale.y;
    if (p.y + rise < height - 0.25) return []; // a few steps, not a way up
    const { w, d } = itemDims(def, item);
    const x = (w * scale.x) / 2 + LANDING;
    const [z0, z1] = [(-d * scale.z) / 2 - LANDING, d * scale.z * (0.5 - HEADROOM)]; // climbs from +Z to -Z
    return [[[-x, z0], [x, z0], [x, z1], [-x, z1]].map(([a, b]) => {
      const q = rotate({ x: a, y: b }, rotationY);
      return { x: q.x + p.x, y: q.y + p.z };
    })];
  });
}

export interface Wells {
  /** Holes in this storey's floor, over the stairs of the storey below. */
  floor: Vec2[][];
  /** Holes in its ceiling, over its own stairs. */
  ceiling: Vec2[][];
}

/** The stairwells through one storey. Only where there is a room on both ends. */
export function wellsOf(building: Building, floor: Floor): Wells {
  const between = (lower: Floor | undefined, upper: Floor | undefined) =>
    lower && upper ? stairwells(lower).filter((hole) => [lower, upper].every((f) => f.rooms.some((r) => hole.every((p) => pointInPolygon(p, r.boundary))))) : [];
  const i = building.floors.indexOf(floor);
  return { floor: between(building.floors[i - 1], floor), ceiling: between(floor, building.floors[i + 1]) };
}
