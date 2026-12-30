import { ShapeUtils, Vector2 } from 'three';
import { DEFAULT_WALL_MATERIAL_ID, OPEN_CEILING_ID } from '../../catalog/materials';
import { wallNormal } from '../../geometry/openings';
import { pointInPolygon } from '../../geometry/polygon';
import { roomHeight } from '../../geometry/roomHeight';
import { faceGrid, type Rect } from '../../geometry/wallFace';
import { finishOf } from '../../geometry/wallFinishes';
import type { FaceSpan, Side, WallJoints } from '../../geometry/wallJoints';
import { wallAngle, wallLength } from '../../geometry/walls';
import type { Id, Opening, Room, Vec2, Wall } from '../../types/model';
import { SLAB_THICKNESS } from '../../lib/factory';
import { PartBin, Quads, type Vec } from './partBin';
import { addSkirting, addCornice } from './trim';
import type { ShellFloor, ShellNode, ShellOptions } from './types';

/**
 * One wall as a closed solid: two faces with their own finish, reveals in the openings, ends and top.
 * Wall frame: x runs start -> end, +z is the left face. UVs are distance along the wall and height.
 */

const GROUND_FOOTING = 0.08; // how far ground-floor walls reach below the floor, to meet uneven ground
export const TOP_SLAB = 0.1;

/** An opening cut to what actually fits in its wall. */
export interface FittedOpening {
  opening: Opening;
  hole: Rect; // wall frame
  /** Which side is outdoors: 1 = left, -1 = right, 0 = interior wall or free-standing. */
  outside: 1 | -1 | 0;
}

export const sideSign = (side: Side): 1 | -1 => (side === 'left' ? 1 : -1);

/** Does this side of the wall look into a room at the given position along it? */
export const facesRoom = (wall: Wall, along: number, side: Side, rooms: Room[]): boolean => !!roomFacing(wall, along, side, rooms);

function roomFacing(wall: Wall, along: number, side: Side, rooms: Room[]): Room | undefined {
  const n = wallNormal(wall);
  const theta = wallAngle(wall);
  const d = sideSign(side) * (wall.thickness / 2 + 0.03);
  const p: Vec2 = { x: wall.start.x + Math.cos(theta) * along + n.x * d, y: wall.start.y + Math.sin(theta) * along + n.y * d };
  return rooms.find((r) => pointInPolygon(p, r.boundary));
}

export function fitOpenings(wall: Wall, joints: WallJoints, openings: Opening[], rooms: Room[]): FittedOpening[] {
  const margin = 0.02;
  const lo = Math.max(joints.left[0].a0, joints.right[0].a0) + margin;
  const hi = Math.min(joints.left[joints.left.length - 1].a1, joints.right[joints.right.length - 1].a1) - margin;
  return openings
    .filter((o) => o.hostWallId === wall.id)
    .map((opening) => {
      const left = facesRoom(wall, opening.offset, 'left', rooms);
      const right = facesRoom(wall, opening.offset, 'right', rooms);
      const hole: Rect = {
        x0: Math.max(lo, opening.offset - opening.width / 2),
        x1: Math.min(hi, opening.offset + opening.width / 2),
        y0: Math.max(0, opening.sillHeight),
        y1: Math.min(wall.height - 0.05, opening.sillHeight + opening.height),
      };
      return { opening, hole, outside: left === right ? (0 as const) : left ? (-1 as const) : (1 as const) };
    })
    .filter(({ hole }) => hole.x1 - hole.x0 > 0.1 && hole.y1 - hole.y0 > 0.1);
}

export function buildWall(wall: Wall, joints: WallJoints, fitted: FittedOpening[], floor: ShellFloor, opts: ShellOptions): ShellNode {
  const bin = new PartBin();
  const half = wall.thickness / 2;
  const y0 = floor.index > 0 ? -SLAB_THICKNESS : -GROUND_FOOTING;
  const y1 = opts.topSlab && wall.height >= floor.height - 0.01 ? Math.max(wall.height, floor.height + TOP_SLAB) : wall.height;
  // Holes that start at the floor are cut from just below it, so no sliver is left in the doorway.
  const holes = fitted.map((f) => ({ ...f.hole, y0: f.hole.y0 < 0.01 ? y0 : f.hole.y0 }));

  const finish = (side: Side, span: FaceSpan): Id =>
    finishOf(wall, { side, from: span.draw0, to: span.draw1 }) ??
    (facesRoom(wall, (span.a0 + span.a1) / 2, side, floor.rooms) ? DEFAULT_WALL_MATERIAL_ID : opts.facadeMaterialId);
  const finishAt = (side: Side, x: number): Id =>
    finish(side, joints[side].find((s) => x >= s.draw0 && x <= s.draw1) ?? joints[side][x > half ? joints[side].length - 1 : 0]);

  for (const side of ['left', 'right'] as const) {
    const z = sideSign(side) * half;
    for (const span of joints[side]) {
      const q = new Quads();
      for (const c of faceGrid({ x0: span.draw0, x1: span.draw1, y0, y1 }, holes).cells) {
        const [a, b] = side === 'left' ? [c.x0, c.x1] : [c.x1, c.x0];
        q.quad([a, c.y0, z], [b, c.y0, z], [b, c.y1, z], [a, c.y1, z], [[a, c.y0], [b, c.y0], [b, c.y1], [a, c.y1]]);
      }
      if (!q.empty) bin.add(finish(side, span), q.build(), undefined, { surface: side });
    }
  }

  // Reveals: each half of the wall's depth continues the finish of its own face. Doors line theirs with timber.
  const cased = fitted.filter((f) => f.opening.kind === 'door').map((f) => f.hole);
  const whole = { x0: joints.left[0].a0, x1: joints.left[joints.left.length - 1].a1, y0, y1 };
  for (const e of faceGrid(whole, holes).edges) {
    const mx = (e.x0 + e.x1) / 2;
    if (e.y1 <= 0 || cased.some((h) => mx >= h.x0 - 1e-3 && mx <= h.x1 + 1e-3)) continue;
    for (const side of ['left', 'right'] as const) {
      const [zb, zf] = side === 'left' ? [0, half] : [-half, 0];
      bin.add(finishAt(side, mx), reveal(e, zb, zf), undefined, { surface: side });
    }
  }

  for (const e of joints.ends) {
    const q = new Quads();
    const w = Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y);
    q.quad([e.from.x, y0, e.from.y], [e.to.x, y0, e.to.y], [e.to.x, y1, e.to.y], [e.from.x, y1, e.from.y], [[0, y0], [w, y0], [w, y1], [0, y1]]);
    bin.add(finishAt(e.side, e.from.x), q.build(), undefined, { surface: e.side });
  }

  // The unshaded fast view needs a dark cut line to tell walls apart from above.
  bin.add(opts.detail ? DEFAULT_WALL_MATERIAL_ID : 'mat.paint.charcoal', flatPolygon(joints.outline, y1, 1));
  if (floor.index > 0) bin.add(opts.facadeMaterialId, flatPolygon(joints.outline, y0, -1));

  if (opts.detail) {
    const lined = (id: Id) => !/^mat\.(sheet|steel|glass|concrete)/.test(id); // cladding and bare concrete meet the floor without mouldings
    for (const side of ['left', 'right'] as const)
      for (const span of joints[side]) {
        const room = roomFacing(wall, (span.a0 + span.a1) / 2, side, floor.rooms);
        if (!room || room.ceilingMaterialId === OPEN_CEILING_ID || !lined(finish(side, span))) continue;
        addSkirting(bin, side, half, span, fitted);
        if (opts.ceiling && floor.height >= 3 && wall.height >= floor.height - 0.01 && roomHeight(room, floor) === floor.height) addCornice(bin, side, half, span, floor.height);
      }
  }

  return { ref: { type: 'wall', id: wall.id }, position: [wall.start.x, 0, wall.start.y], rotationY: -wallAngle(wall), parts: bin.parts() };
}

function reveal(e: { x0: number; y0: number; x1: number; y1: number; nx: number; ny: number }, zb: number, zf: number) {
  const q = new Quads();
  const upright = e.nx !== 0;
  // Order the edge so that, with z towards the viewer's right-hand side, the quad faces into the hole.
  const [a, b]: [Vec, Vec] =
    e.nx > 0 || e.ny < 0 ? [[e.x0, e.y0, zb], [e.x1, e.y1, zb]] : [[e.x1, e.y1, zb], [e.x0, e.y0, zb]];
  const at = (p: Vec, z: number): Vec => [p[0], p[1], z];
  const uv = (p: Vec): [number, number] => (upright ? [p[0] + e.nx * p[2], p[1]] : [p[0], p[1] + p[2]]);
  const pts = [a, b, at(b, zf), at(a, zf)] as const;
  q.quad(...pts, [uv(pts[0]), uv(pts[1]), uv(pts[2]), uv(pts[3])]);
  return q.build();
}

/** Horizontal polygon at height y. Points are (x, z); `up` is 1 for a top and -1 for an underside. */
export function flatPolygon(points: Vec2[], y: number, up: 1 | -1, uv: (x: number, z: number) => [number, number] = (x, z) => [x, z], holes: Vec2[][] = []) {
  const q = new Quads();
  const [contour, ...rings] = [points, ...holes].map((ring) => ring.map((p) => new Vector2(p.x, p.y)));
  const all = [contour, ...rings].flat();
  for (const [i, j, k] of ShapeUtils.triangulateShape(contour, rings)) {
    const [a, b, c] = [all[i], all[j], all[k]];
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const [p, r, s] = cross * up < 0 ? [a, b, c] : [a, c, b]; // x cross z points down
    q.triangle([p.x, y, p.y], [r.x, y, r.y], [s.x, y, s.y], [0, up, 0], (v) => uv(v[0], v[2]));
  }
  return q.build();
}

export const isDrawable = (w: Wall): boolean => wallLength(w) > 1e-3;
