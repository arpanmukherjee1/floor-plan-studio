import { CylinderGeometry, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Rect } from '../../geometry/wallFace';
import { metricBoxUV } from '../materials';
import { Quads, type Vec } from './partBin';

/**
 * Joinery primitives: a cross-section run along a line (skirting, sills) or around a rectangle with
 * mitred corners (casings, window frames, door panels). Sections are lists of 2D points.
 */

export type Section = readonly (readonly [number, number])[];

interface Normals {
  start: [number, number];
  end: [number, number];
}

/**
 * Section normals (travel direction turned 90 degrees). Shallow corners are shaded smooth, and the longer
 * neighbour wins, so a small chamfer reads as a rounded edge while the big faces stay flat.
 */
function sectionNormals(s: Section, closed: boolean): Normals[] {
  const n = s.length - 1;
  const flat = Array.from({ length: n }, (_, i) => {
    const dx = s[i + 1][0] - s[i][0];
    const dy = s[i + 1][1] - s[i][1];
    const l = Math.hypot(dx, dy) || 1;
    return { x: -dy / l, y: dx / l, l };
  });
  const at = (i: number, j: number): [number, number] => {
    const a = flat[i];
    const b = closed ? flat[(j + n) % n] : flat[j];
    if (!b || a.x * b.x + a.y * b.y < 0.5) return [a.x, a.y];
    if (a.l > b.l * 3) return [a.x, a.y];
    if (b.l > a.l * 3) return [b.x, b.y];
    const l = Math.hypot(a.x + b.x, a.y + b.y);
    return [(a.x + b.x) / l, (a.y + b.y) / l];
  };
  return flat.map((_, i) => ({ start: at(i, i - 1), end: at(i, i + 1) }));
}

function lengths(s: Section): number[] {
  const out = [0];
  for (let i = 1; i < s.length; i++) out.push(out[i - 1] + Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]));
  return out;
}

export interface RunOptions {
  /** Shift of the end per metre of projection, for mitred corners. */
  slope0?: number;
  slope1?: number;
  cap0?: boolean;
  cap1?: boolean;
}

/** Run a section along x from x0 to x1. Section points are (projection z, height y), bottom to top. */
export function mouldRun(section: Section, x0: number, x1: number, o: RunOptions = {}): BufferGeometry {
  const q = new Quads();
  // (z, y) travel turned 90 degrees points into the wall, hence the sign flip.
  const normals = sectionNormals(section, false);
  const v = lengths(section);
  const left = (i: number): Vec => [x0 + (o.slope0 ?? 0) * section[i][0], section[i][1], section[i][0]];
  const right = (i: number): Vec => [x1 + (o.slope1 ?? 0) * section[i][0], section[i][1], section[i][0]];
  for (let i = 0; i < section.length - 1; i++) {
    const [a, b, c, d] = [left(i), right(i), right(i + 1), left(i + 1)];
    const n0: Vec = [0, -normals[i].start[1], -normals[i].start[0]];
    const n1: Vec = [0, -normals[i].end[1], -normals[i].end[0]];
    q.quad(a, b, c, d, [[a[0], v[i]], [b[0], v[i]], [c[0], v[i + 1]], [d[0], v[i + 1]]], [n0, n0, n1, n1]);
  }
  const uv = (p: Vec): [number, number] => [p[2], p[1]];
  for (let i = 1; i < section.length - 1; i++) {
    if (o.cap0) q.triangle(left(0), left(i), left(i + 1), [-1, 0, 0], uv);
    if (o.cap1) q.triangle(right(0), right(i + 1), right(i), [1, 0, 0], uv);
  }
  return q.build();
}

/**
 * Run a section around a rectangle, mitred at the corners. Section points are (distance outside the
 * rectangle, z), ordered so the visible surface is on the left of travel: inner edge back to front, then outwards.
 * With `openBottom` the frame has no bottom rail and its legs stand on the rectangle's bottom edge.
 */
export function mouldFrame(r: Rect, section: Section, openBottom = false): BufferGeometry {
  const q = new Quads();
  const first = section[0];
  const last = section[section.length - 1];
  const normals = sectionNormals(section, first[0] === last[0] && first[1] === last[1]);
  const v = lengths(section);
  const corner = (k: number, i: number): Vec => {
    const [o, z] = section[i];
    const x = k === 0 || k === 3 ? r.x0 - o : r.x1 + o;
    const y = k >= 2 ? r.y1 + o : openBottom ? r.y0 : r.y0 - o;
    return [x, y, z];
  };
  const outward: Vec[] = [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]];
  for (let k = openBottom ? 1 : 0; k < 4; k++) {
    const u = (p: Vec) => (k % 2 ? p[1] : p[0]);
    const turn = (n: [number, number]): Vec => [outward[k][0] * n[0], outward[k][1] * n[0], n[1]];
    for (let i = 0; i < section.length - 1; i++) {
      const a = corner(k, i + 1);
      const b = corner((k + 1) % 4, i + 1);
      const c = corner((k + 1) % 4, i);
      const d = corner(k, i);
      const n1 = turn(normals[i].end);
      const n0 = turn(normals[i].start);
      q.quad(a, b, c, d, [[u(a), v[i + 1]], [u(b), v[i + 1]], [u(c), v[i]], [u(d), v[i]]], [n1, n1, n0, n0]);
    }
  }
  return q.build();
}

/** Closed bar section `width` wide from the inner edge, between z0 and z1, with softened edges. */
export function barSection(width: number, z0: number, z1: number, soft = 0.003): Section {
  if (soft <= 0) return [[0, z0], [0, z1], [width, z1], [width, z0], [0, z0]];
  return [
    [0, z0 + soft], [0, z1 - soft], [soft, z1], [width - soft, z1], [width, z1 - soft],
    [width, z0 + soft], [width - soft, z0], [soft, z0], [0, z0 + soft],
  ];
}

/** Box with softened edges, centred on the origin; wood grain along `grain`. */
export function softBox(w: number, h: number, d: number, soft = 0.003, grain: 'x' | 'y' | 'z' = 'x'): BufferGeometry {
  const r = Math.min(soft, w / 2.01, h / 2.01, d / 2.01);
  return metricBoxUV(new RoundedBoxGeometry(w, h, d, 1, r), undefined, grain);
}

/** Cylinder with its axis along y (default) or z. */
export function rod(radius: number, length: number, axis: 'y' | 'z' = 'y', segments = 16): BufferGeometry {
  const g = new CylinderGeometry(radius, radius, length, segments);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return metricBoxUV(g);
}
