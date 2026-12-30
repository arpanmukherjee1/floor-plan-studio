import { SLAB_THICKNESS } from '../../lib/factory';
import { OPEN_CEILING_ID } from '../../catalog/materials';
import { roomHeight } from '../../geometry/roomHeight';
import { longAxisAngle } from '../../geometry/polygon';
import { pointInPolygon } from '../../geometry/roomFaces';
import type { Room, Vec2 } from '../../types/model';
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
  const inRoom = (holes: Vec2[][] = []) => holes.filter((h) => h.every((p) => pointInPolygon(p, pts)));
  const down = inRoom(floor.wells?.floor);
  const up = inRoom(floor.wells?.ceiling);
  const uv = (x: number, z: number): [number, number] => [x * c + z * s - u0, z * c - x * s - v0];

  bin.add(room.floorMaterialId, flatPolygon(pts, 0, 1, uv, down), undefined, { surface: 'floor', castShadow: floor.index > 0 });
  // The slab shows where a room has no walls round it, and from below under an overhang.
  const bottom = -SLAB_THICKNESS;
  bin.add(TRIM.stone, slabEdge(room.boundary, bottom, 0));
  for (const hole of down) bin.add(TRIM.paint, slabEdge(hole, bottom, 0, true));
  if (floor.index > 0) bin.add(opts.facadeMaterialId, flatPolygon(pts, bottom, -1, undefined, down));

  if (opts.ceiling && room.ceilingMaterialId !== OPEN_CEILING_ID) {
    const height = roomHeight(room, floor);
    bin.add(room.ceilingMaterialId, flatPolygon(pts, height - CEILING_GAP, -1, uv, up), undefined, { surface: 'ceiling' });
    // Unseen, facing down inside the slab. Shadow maps draw back faces, and the ceiling alone is too close to
    // the wall tops: sunlight would leak in along the cornice.
    bin.add(TRIM.stone, flatPolygon(pts, height + TOP_SLAB - 0.01, -1, undefined, up), undefined, { surface: 'ceiling' });
    for (const hole of up) bin.add(TRIM.paint, slabEdge(hole, height - CEILING_GAP, height + TOP_SLAB - 0.01, true), undefined, { surface: 'ceiling' });
    if (opts.topSlab || height < floor.height - 0.5) bin.add(TRIM.stone, flatPolygon(pts, height + TOP_SLAB - 0.002, 1, undefined, up), undefined, { surface: 'ceiling' });
  }
  return { ref: { type: 'room', id: room.id }, position: [0, 0, 0], rotationY: 0, parts: bin.parts() };
}

/** Vertical band along an outline, facing out; `inward` for the sides of a hole. */
function slabEdge(outline: Vec2[], y0: number, y1: number, inward = false) {
  const q = new Quads();
  const area = outline.reduce((sum, p, i) => {
    const n = outline[(i + 1) % outline.length];
    return sum + p.x * n.y - n.x * p.y;
  }, 0);
  const pts = area > 0 !== inward ? outline : [...outline].reverse();
  let u = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    q.quad([b.x, y0, b.y], [a.x, y0, a.y], [a.x, y1, a.y], [b.x, y1, b.y], [[u + l, y0], [u, y0], [u, y1], [u + l, y1]]);
    u += l;
  });
  return q.build();
}
