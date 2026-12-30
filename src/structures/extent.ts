import type { Floor, Site, Vec2 } from '../types/model';

/** How much ground a project covers. Everything that has to scale with it (cameras, light, walking) asks here. */

export interface Extent {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const grow = (e: Extent, p: Vec2, r = 0): void => {
  e.minX = Math.min(e.minX, p.x - r);
  e.minY = Math.min(e.minY, p.y - r);
  e.maxX = Math.max(e.maxX, p.x + r);
  e.maxY = Math.max(e.maxY, p.y + r);
};

type Building = Pick<Floor, 'walls' | 'items' | 'structure'>;

/** Bounds of walls, structure, items, markings and the zones that are part of a sports ground. Undefined when empty. */
export function projectExtent(floors: Building[], site?: Site, withZones: 'grounds' | 'all' | 'none' = 'grounds'): Extent | undefined {
  const e: Extent = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const f of floors) {
    for (const w of f.walls) for (const p of [w.start, w.end]) grow(e, p, w.thickness / 2);
    for (const m of f.structure ?? []) for (const p of [m.from, m.to]) grow(e, { x: p.x, y: p.z });
    for (const i of f.items) grow(e, { x: i.transform.position.x, y: i.transform.position.z }, Math.min(6, Number(i.params?.width ?? 1) / 2));
  }
  if (site && withZones !== 'none') {
    for (const m of site.markings ?? []) for (const p of m.points) grow(e, p);
    for (const z of site.zones) if (withZones === 'all' || z.kind === 'pitch' || z.kind === 'court' || z.kind === 'pool') for (const p of z.boundary) grow(e, p);
  }
  return e.minX < e.maxX || e.minY < e.maxY ? e : undefined;
}

/** The longer side of the project's ground, metres. */
export const extentSize = (e: Extent | undefined): number => (e ? Math.max(e.maxX - e.minX, e.maxY - e.minY) : 0);
