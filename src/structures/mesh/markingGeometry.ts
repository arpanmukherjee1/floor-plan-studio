import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';
import { GROUND_Y, zoneLift } from '../../site/constants';
import { pointInPolygon } from '../../site/geometry/polygon';
import type { Floor, SiteZone, SurfaceMarking, Vec2 } from '../../types/model';
import { lineStrips } from '../markingShapes';

/** Painted lines and areas as flat geometry lying on whatever is below them, merged by colour. */

export interface PaintMesh {
  color: string;
  geometry: BufferGeometry;
  /** Which marking the triangle belongs to. */
  markingAt: (face: number) => SurfaceMarking | undefined;
}

const LIFT = 0.004; // m above the surface
const COAT = 0.0004; // each change of colour is a new coat on top of the last
const COATS = 14;

/** World height of the surface a marking lies on. */
export function surfaceUnder(m: SurfaceMarking, zones: SiteZone[], floors: Floor[]): number {
  if (m.floorId) return floors.find((f) => f.id === m.floorId)?.elevation ?? 0;
  const [a, b] = [m.points[0], m.points[1] ?? m.points[0]];
  const p = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const under = zones.filter((z) => z.boundary.length > 2 && pointInPolygon(p, z.boundary)).map(zoneLift);
  if (!under.length) return GROUND_Y;
  const pool = under.find((y) => y < -0.1);
  return GROUND_Y + (pool ?? Math.max(...under));
}

export function buildMarkings(markings: SurfaceMarking[], zones: SiteZone[], floors: Floor[]): PaintMesh[] {
  const byColor = new Map<string, { pos: number[]; ends: number[]; of: SurfaceMarking[] }>();
  let coat = 0;
  let last = '';
  for (const m of markings) {
    if (m.color !== last) [coat, last] = [coat + 1, m.color];
    const y = surfaceUnder(m, zones, floors) + LIFT + (coat % COATS) * COAT;
    let mesh = byColor.get(m.color);
    if (!mesh) byColor.set(m.color, (mesh = { pos: [], ends: [], of: [] }));
    const { pos } = mesh;
    // plan x, y is world x, z: a triangle facing up runs the other way round
    const triangle = (a: Vec2, b: Vec2, c: Vec2) => {
      const up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0;
      for (const p of up ? [a, b, c] : [a, c, b]) pos.push(p.x, y, p.y);
    };
    if (m.filled && m.points.length > 2) {
      const ring = m.points.map((p) => new Vector2(p.x, p.y));
      for (const [i, j, k] of ShapeUtils.triangulateShape(ring, [])) triangle(m.points[i], m.points[j], m.points[k]);
    } else
      for (const [a, b, c, d] of lineStrips(m)) {
        triangle(a, b, c);
        triangle(a, c, d);
      }
    mesh.ends.push(pos.length / 9);
    mesh.of.push(m);
  }
  return [...byColor].filter(([, { pos }]) => pos.length).map(([color, { pos, ends, of }]) => {
    const geometry = new BufferGeometry();
    const n = pos.length / 3;
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geometry.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geometry.setAttribute('uv', new BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => pos[Math.floor(i / 2) * 3 + (i % 2) * 2]), 2));
    return { color, geometry, markingAt: (face) => of[ends.findIndex((e) => face < e)] };
  });
}
