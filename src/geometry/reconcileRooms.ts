import { DEFAULT_CEILING_MATERIAL_ID, DEFAULT_FLOOR_MATERIAL_ID } from '../catalog/materials';
import { newId } from '../lib/id';
import type { Room, Vec2 } from '../types/model';
import { pointInPolygon } from './roomFaces';
import { polygonCentroid, type DetectedRoom } from './rooms';
import { dist } from './vec';

const SAME_SPOT = 0.6; // m the middle of a room may move and still be the same room

/** A point inside the polygon: its middle, or for L shapes the middle of a corner triangle that lies inside. */
function inside(poly: Vec2[]): Vec2 {
  const middle = polygonCentroid(poly);
  if (pointInPolygon(middle, poly)) return middle;
  return (
    poly
      .map((b, i) => polygonCentroid([poly[(i + poly.length - 1) % poly.length], b, poly[(i + 1) % poly.length]]))
      .find((p) => pointInPolygon(p, poly)) ?? middle
  );
}

/**
 * Turn freshly detected outlines into rooms, keeping names and finishes. A room that was split passes its
 * finishes to both halves and its name to the larger one; merged rooms keep the larger one's.
 */
export function reconcileRooms(existing: Room[], detected: DetectedRoom[]): Room[] {
  const old = existing.filter((r) => r.auto);
  const used = new Set<Room>();
  const taken = new Set(existing.map((r) => r.name));
  const kept = new Map<DetectedRoom, Room>();

  for (const d of detected) {
    const near = old
      .map((r) => ({ r, off: dist(polygonCentroid(r.boundary), d.centroid) }))
      .filter(({ r, off }) => off < SAME_SPOT && !used.has(r))
      .sort((a, b) => a.off - b.off)[0];
    if (near) {
      used.add(near.r);
      kept.set(d, near.r);
    }
  }

  const freshName = () => {
    let n = detected.length;
    while (taken.has(`Room ${n}`)) n++;
    taken.add(`Room ${n}`);
    return `Room ${n}`;
  };
  const made = new Map<DetectedRoom, Room>();
  for (const d of [...detected].sort((a, b) => b.areaSqm - a.areaSqm)) {
    const shape = { boundary: d.boundary, areaSqm: d.areaSqm };
    const same = kept.get(d);
    if (same) {
      made.set(d, { ...same, ...shape });
      continue;
    }
    const from = old
      .filter((r) => pointInPolygon(inside(d.boundary), r.boundary) || pointInPolygon(inside(r.boundary), d.boundary))
      .sort((a, b) => b.areaSqm - a.areaSqm);
    const heir = from.find((r) => !used.has(r));
    if (heir) {
      used.add(heir);
      made.set(d, { ...heir, ...shape });
    } else {
      made.set(d, {
        id: newId(),
        name: freshName(),
        ...shape,
        floorMaterialId: from[0]?.floorMaterialId ?? DEFAULT_FLOOR_MATERIAL_ID,
        ceilingMaterialId: from[0]?.ceilingMaterialId ?? DEFAULT_CEILING_MATERIAL_ID,
        auto: true,
      });
    }
  }
  return detected.map((d) => made.get(d)!);
}
