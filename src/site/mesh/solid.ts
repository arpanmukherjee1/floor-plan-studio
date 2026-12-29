import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';
import type { Vec2, Vec3 } from '../../types/model';
import { offsetPolygon, orient } from '../geometry/polygon';
import { dist } from '../../geometry/vec';

/**
 * Builds merged, flat-shaded geometry with UVs in metres from plan outlines.
 * One builder per material: paving, boards, fences and roof parts all end up as a single mesh.
 */

/** Rotates and shifts the texture so each board or stone shows its own piece of it. */
export interface UvFrame {
  angle?: number;
  u?: number;
  v?: number;
}

const p3 = (p: Vec2, y: number): Vec3 => ({ x: p.x, y, z: p.y });

export class SolidBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];

  get empty(): boolean {
    return this.pos.length === 0;
  }

  /** Counter-clockwise from outside. */
  triangle(a: Vec3, b: Vec3, c: Vec3, uvs: [number, number][]): void {
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-10) return;
    nx /= l;
    ny /= l;
    nz /= l;
    for (const [i, p] of [a, b, c].entries()) {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(nx, ny, nz);
      this.uv.push(...uvs[i]);
    }
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, uvs: [number, number][]): void {
    this.triangle(a, b, c, [uvs[0], uvs[1], uvs[2]]);
    this.triangle(a, c, d, [uvs[0], uvs[2], uvs[3]]);
  }

  /** Planar polygon; `uv` maps a point to metres on the surface. */
  face(points: Vec3[], uv: (p: Vec3) => [number, number]): void {
    for (let i = 1; i + 1 < points.length; i++)
      this.triangle(points[0], points[i], points[i + 1], [uv(points[0]), uv(points[i]), uv(points[i + 1])]);
  }

  /** Level polygon at height y, facing up or down, with optional holes. */
  flat(poly: Vec2[], y: number, frame: UvFrame = {}, holes: Vec2[][] = [], down = false): void {
    const uv = planUv(frame);
    const outline = orient(poly);
    const rings = holes.map((h) => [...orient(h)].reverse());
    const all = [outline, ...rings].flat();
    const v2 = (r: Vec2[]) => r.map((p) => new Vector2(p.x, p.y));
    for (const [i, j, k] of ShapeUtils.triangulateShape(v2(outline), rings.map(v2))) {
      const t = down ? [all[i], all[j], all[k]] : [all[i], all[k], all[j]];
      this.triangle(p3(t[0], y), p3(t[1], y), p3(t[2], y), [uv(t[0]), uv(t[1]), uv(t[2])]);
    }
  }

  /** Band between two outlines with the same point count: sides, bevels, basin walls. Faces out. */
  band(lower: Vec2[], y0: number, upper: Vec2[], y1: number, frame: UvFrame = {}): void {
    let along = frame.u ?? 0;
    const v0 = frame.v ?? 0;
    const h = Math.hypot(y1 - y0, dist(lower[0], upper[0]));
    lower.forEach((a, i) => {
      const j = (i + 1) % lower.length;
      const l = dist(a, lower[j]);
      // plan is mirrored seen from above, so b -> a runs left to right from outside
      this.quad(p3(lower[j], y0), p3(a, y0), p3(upper[i], y1), p3(upper[j], y1), [
        [along + l, v0],
        [along, v0],
        [along, v0 + h],
        [along + l, v0 + h],
      ]);
      along += l;
    });
  }

  /** Slab or stone standing on y0 with a small chamfer round the top. */
  prism(poly: Vec2[], y0: number, y1: number, bevel = 0, frame: UvFrame = {}, holes: Vec2[][] = []): void {
    const line = orient(poly);
    const top = bevel ? offsetPolygon(line, -bevel) : line;
    this.band(line, y0, line, y1 - bevel, frame);
    if (bevel) this.band(line, y1 - bevel, top, y1, frame);
    this.flat(top, y1, frame, holes);
  }

  /** Straight timber in plan from a to b; `width` across, y0..y1 high. Texture grain follows its length. */
  beam(a: Vec2, b: Vec2, width: number, y0: number, y1: number, bevel = 0, frame: UvFrame = {}): void {
    const l = dist(a, b) || 1;
    const nx = (-(b.y - a.y) / l) * (width / 2);
    const ny = ((b.x - a.x) / l) * (width / 2);
    const outline = [
      { x: a.x - nx, y: a.y - ny },
      { x: b.x - nx, y: b.y - ny },
      { x: b.x + nx, y: b.y + ny },
      { x: a.x + nx, y: a.y + ny },
    ];
    this.prism(outline, y0, y1, bevel, { angle: Math.atan2(b.y - a.y, b.x - a.x), ...frame });
    this.flat(outline, y0, frame, [], true);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    return g;
  }
}

function planUv({ angle = 0, u = 0, v = 0 }: UvFrame): (p: Vec2) => [number, number] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return (p) => [p.x * c + p.y * s + u, -p.x * s + p.y * c + v];
}
