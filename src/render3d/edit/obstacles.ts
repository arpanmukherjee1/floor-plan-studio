import type { Object3D } from 'three';
import type { Floor, Id } from '../../types/model';
import { footprintsOverlap, wallFootprint, type Footprint } from './placement';
import { findByRef, footprintAt, measure, type Extent } from './sceneRefs';

const THIN = 0.04; // rugs and mats: things may stand on them
const REST = 0.02; // a vase standing on a table touches it, it doesn't collide

/** Snapshot of everything an item could bump into, taken once when a drag starts. */
export function obstacles(root: Object3D, floor: Floor, except?: Id): (e: Extent, x: number, y: number, z: number, r: number) => boolean {
  const items: { foot: Footprint; y0: number; y1: number }[] = [];
  for (const it of floor.items) {
    if (it.id === except) continue;
    const o = findByRef(root, { type: 'item', id: it.id });
    const e = o && measure(o);
    if (!e || e.h < THIN) continue;
    const { position: p, rotationY } = it.transform;
    items.push({ foot: footprintAt(e, p.x, p.z, rotationY), y0: p.y + e.bottom, y1: p.y + e.bottom + e.h });
  }
  const walls = floor.walls.map((w) => ({ foot: wallFootprint(w), y1: w.height }));

  return (e, x, y, z, r) => {
    if (e.h < THIN) return false;
    const foot = footprintAt(e, x, z, r);
    const y0 = y + e.bottom;
    const y1 = y0 + e.h;
    return (
      items.some((o) => y0 < o.y1 - REST && y1 > o.y0 + REST && footprintsOverlap(foot, o.foot)) ||
      walls.some((w) => y0 < w.y1 && footprintsOverlap(foot, w.foot, 0.03))
    );
  };
}
