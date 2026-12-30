import type { RoofKind, Vec2, Vec3 } from '../../types/model';
import { dist, lerp, mid, normalize, rotate, sub } from '../../geometry/vec';
import { clipHalfPlane, mainAngle, offsetPolygon, orient, signedArea } from './polygon';
import { splitIntoRects, type RectPart } from './rectParts';

/**
 * Pitched roof shapes as plain polygons (world metres, y up). The mesh and the 2D plan both draw these.
 *
 * Boxed eaves: a level soffit at the wall top, a fascia, then the slopes start on top of the
 * fascia at the overhang line. So nothing of the roof ever dips below the wall top.
 *
 * L, T and U shapes are split into rectangles. Every wing gets its own roof that runs on into the
 * roof it leans against; the slopes simply intersect, which is what forms the valleys.
 */

export const FASCIA_HEIGHT = 0.18;
const MAX_RISE = 8; // m from eaves to ridge: a house's roof pitch on a wide hall would tower over everything

export interface RoofSlope {
  /** Counter-clockwise seen from outside. */
  points: Vec3[];
  /** Eave the slope rises from, for laying tiles in rows. */
  eave: [Vec2, Vec2];
  pitch: number; // radians
}

export type Segment3 = [Vec3, Vec3];

export interface PitchedRoof {
  slopes: RoofSlope[];
  /** Triangular walls under gable ends, facing out. */
  gables: Vec3[][];
  /** Ends of the boxed eaves beside each gable wall, facing out. */
  eaveEnds: Vec3[][];
  /** Level undersides at the wall top. */
  soffits: Vec2[][];
  /** Fascia lines at the top of the fascia (gutters hang here), outside on the right of a->b in plan. */
  eaves: Segment3[];
  /** Sloping edges above gable walls. */
  verges: Segment3[];
  /** Ridge and hip lines. */
  ridges: Segment3[];
}

/** What happens at one side of a roof part. */
export type SideKind = 'eave' | 'gable' | 'joined';

/** Null when the outline can't carry a pitched roof (slanted walls in a non-convex plan); use a flat one. */
export function pitchedRoof(
  outline: Vec2[],
  kind: Extract<RoofKind, 'gable' | 'hip'>,
  pitchDeg: number,
  overhang: number,
  wallTop: number,
): PitchedRoof | null {
  const poly = orient(outline);
  const angle = mainAngle(poly);
  const local = poly.map((p) => rotate(p, -angle));
  const tan = Math.min(Math.tan((Math.min(60, Math.max(5, pitchDeg)) * Math.PI) / 180), MAX_RISE / halfSpan(local));
  const roof: PitchedRoof = { slopes: [], gables: [], eaveEnds: [], soffits: [], eaves: [], verges: [], ridges: [] };
  if (isRectilinear(local)) {
    for (const part of splitIntoRects(local)) {
      const { corners, sides } = roofPart(part, kind);
      addPart(roof, corners.map((p) => rotate(p, angle)), sides, tan, overhang, wallTop);
    }
    return roof;
  }
  if (!isConvex(poly)) return null;
  addPart(roof, poly, poly.map(() => 'eave'), tan, overhang, wallTop);
  return roof;
}

const halfSpan = (local: Vec2[]): number => {
  const [xs, ys] = [local.map((p) => p.x), local.map((p) => p.y)];
  return Math.max(0.5, Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2);
};

const isRectilinear = (poly: Vec2[]): boolean =>
  poly.every((a, i) => {
    const d = normalize(sub(poly[(i + 1) % poly.length], a));
    return Math.min(Math.abs(d.x), Math.abs(d.y)) < 0.01;
  });

const isConvex = (poly: Vec2[]): boolean =>
  poly.every((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const r = poly[(i + 2) % poly.length];
    return signedArea([p, q, r]) > -1e-6;
  });

/** Side order matches `rect()`: min y, max x, max y, min x. */
function roofPart(part: RectPart, kind: 'gable' | 'hip'): { corners: Vec2[]; sides: SideKind[] } {
  const { minX, minY, maxX, maxY } = part;
  const end: SideKind = kind === 'gable' ? 'gable' : 'eave';
  const sides: SideKind[] = part.ridge === 'x' ? ['eave', end, 'eave', end] : [end, 'eave', end, 'eave'];
  if (part.joined !== undefined) sides[part.joined] = 'joined';
  return {
    corners: [
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
    ],
    sides,
  };
}

/** Roof over one convex outline. Each eave carries a plane; the roof is the lowest plane at every point. */
function addPart(roof: PitchedRoof, walls: Vec2[], sides: SideKind[], tan: number, overhang: number, wallTop: number): void {
  const n = walls.length;
  const edge = offsetPolygon(walls, sides.map((s) => (s === 'joined' ? 0 : overhang)));
  const base = wallTop + FASCIA_HEIGHT;
  const planes = sides.flatMap((s, i) => {
    if (s !== 'eave') return [];
    const a = edge[i];
    const d = normalize(sub(edge[(i + 1) % n], a));
    return [{ i, inward: (p: Vec2) => (p.y - a.y) * d.x - (p.x - a.x) * d.y }];
  });
  const height = (p: Vec2) => base + Math.max(0, Math.min(...planes.map((q) => q.inward(p)))) * tan;
  const lift = (p: Vec2): Vec3 => ({ x: p.x, y: height(p), z: p.y });
  const onOutline = (p: Vec2) =>
    edge.findIndex((a, i) => {
      const b = edge[(i + 1) % n];
      return dist(a, p) + dist(p, b) - dist(a, b) < 1e-5;
    });

  for (const plane of planes) {
    let face = edge;
    for (const other of planes) if (other !== plane) face = clipHalfPlane(face, (p) => other.inward(p) - plane.inward(p));
    face = face.filter((p, i) => dist(p, face[(i + 1) % face.length]) > 1e-5);
    if (face.length < 3) continue;
    // plan order is clockwise seen from above, so flip it to face the sky
    roof.slopes.push({
      points: [...face].reverse().map(lift),
      eave: [edge[plane.i], edge[(plane.i + 1) % n]],
      pitch: Math.atan(tan),
    });
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length];
      const side = onOutline(mid(a, b));
      if (side < 0) {
        // interior edges appear in two faces; keep one
        if (a.x < b.x - 1e-6 || (Math.abs(a.x - b.x) <= 1e-6 && a.y < b.y)) roof.ridges.push([lift(a), lift(b)]);
      } else if (sides[side] === 'gable') roof.verges.push([lift(a), lift(b)]);
      else if (sides[side] === 'eave') roof.eaves.push([lift(a), lift(b)]);
    });
  }

  sides.forEach((s, i) => {
    if (s !== 'gable') return;
    const a = walls[i];
    const b = walls[(i + 1) % n];
    const floor = (p: Vec2): Vec3 => ({ x: p.x, y: wallTop, z: p.y });
    // the wall stops just under the tiles
    const under = (p: Vec2): Vec3 => ({ x: p.x, y: height(p) - 0.03, z: p.y });
    roof.gables.push([floor(b), floor(a), under(a), under(lerp(a, b, 0.5)), under(b)]);
    const d = normalize(sub(b, a));
    const a2 = { x: a.x - d.x * overhang, y: a.y - d.y * overhang };
    const b2 = { x: b.x + d.x * overhang, y: b.y + d.y * overhang };
    if (overhang > 0.01) roof.eaveEnds.push([floor(a), floor(a2), under(a2), under(a)], [floor(b2), floor(b), under(b), under(b2)]);
  });
  roof.soffits.push(offsetPolygon(walls, sides.map((s) => (s === 'eave' ? overhang : 0))));
}
