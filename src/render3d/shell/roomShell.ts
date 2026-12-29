import { SLAB_THICKNESS } from '../../lib/factory';
import { longAxisAngle } from '../../geometry/polygon';
import type { Room } from '../../types/model';
import { PartBin, Quads } from './partBin';
import { TRIM, type ShellFloor, type ShellNode, type ShellOptions } from './types';
import { flatPolygon, TOP_SLAB } from './wallShell';

/**
 * Floor, slab and ceiling of a room. The outline runs along the wall centrelines, so all edges end inside
 * the walls. Boards and tiles run along the room's long side, starting from one of its corners.
 */

const CEILING_GAP = 0.005; // below the wall tops, clear of any roof underside at the same height

export function buildRoom(room: Room, floor: ShellFloor, opts: ShellOptions): ShellNode {
  const bin = new PartBin();
  const pts = room.boundary;
  const angle = longAxisAngle(pts);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const u0 = Math.min(...pts.map((p) => p.x * c + p.y * s));
  const v0 = Math.min(...pts.map((p) => p.y * c - p.x * s));
  const uv = (x: number, z: number): [number, number] => [x * c + z * s - u0, z * c - x * s - v0];

  bin.add(room.floorMaterialId, flatPolygon(pts, 0, 1, uv), undefined, { surface: 'floor', castShadow: floor.index > 0 });
  // The slab shows where a room has no walls round it, and from below under an overhang.
  const bottom = -SLAB_THICKNESS;
  bin.add(TRIM.stone, slabEdge(room, bottom, 0));
  if (floor.index > 0) bin.add(opts.facadeMaterialId, flatPolygon(pts, bottom, -1));

  if (opts.ceiling) {
    bin.add(room.ceilingMaterialId, flatPolygon(pts, floor.height - CEILING_GAP, -1, uv), undefined, { surface: 'ceiling' });
    // Unseen, facing down inside the slab. Shadow maps draw back faces, and the ceiling alone is too close to
    // the wall tops: sunlight would leak in along the cornice.
    bin.add(TRIM.stone, flatPolygon(pts, floor.height + TOP_SLAB - 0.01, -1));
    if (opts.topSlab) bin.add(TRIM.stone, flatPolygon(pts, floor.height + TOP_SLAB - 0.002, 1));
  }
  return { ref: { type: 'room', id: room.id }, position: [0, 0, 0], rotationY: 0, parts: bin.parts() };
}

function slabEdge(room: Room, y0: number, y1: number) {
  const q = new Quads();
  const area = room.boundary.reduce((sum, p, i) => {
    const n = room.boundary[(i + 1) % room.boundary.length];
    return sum + p.x * n.y - n.x * p.y;
  }, 0);
  const pts = area > 0 ? room.boundary : [...room.boundary].reverse();
  let u = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    q.quad([b.x, y0, b.y], [a.x, y0, a.y], [a.x, y1, a.y], [b.x, y1, b.y], [[u + l, y0], [u, y0], [u, y1], [u + l, y1]]);
    u += l;
  });
  return q.build();
}
