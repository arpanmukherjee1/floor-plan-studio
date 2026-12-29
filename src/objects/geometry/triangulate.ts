import { ShapeUtils, Vector2 } from 'three';
import { pointKey, type Surface, type Triangles } from './surface';

/** Polygon surface -> triangles, box-projected metric UVs, and normals that keep hard edges hard. */

export type Axis = 0 | 1 | 2;

export function triangulate(s: Surface, grain: Axis): Triangles {
  const out: Triangles = { positions: [], uvs: [] };
  const P = s.positions;
  s.faces.forEach((f, fi) => {
    const n = newell(P, f);
    const uv = s.uvs?.[fi];
    const corner = (c: number) => {
      const [x, y, z] = [P[f[c] * 3], P[f[c] * 3 + 1], P[f[c] * 3 + 2]];
      out.positions.push(x, y, z);
      if (uv) out.uvs.push(uv[c * 2], uv[c * 2 + 1]);
      else out.uvs.push(...boxUV([x, y, z], n, grain));
    };
    for (const t of faceTriangles(P, f, n)) {
      const [a, b, c] = t.map((i) => f[i]);
      if (area(P, a, b, c) > 1e-12) t.forEach(corner);
    }
  });
  return out;
}

function faceTriangles(P: number[], f: number[], n: number[]): number[][] {
  if (f.length === 3) return [[0, 1, 2]];
  if (f.length === 4) {
    // split along the shorter diagonal: keeps bent quads smooth
    const d = (a: number, b: number) => Math.hypot(P[f[a] * 3] - P[f[b] * 3], P[f[a] * 3 + 1] - P[f[b] * 3 + 1], P[f[a] * 3 + 2] - P[f[b] * 3 + 2]);
    return d(0, 2) <= d(1, 3) + 1e-9 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
  }
  const a = dominant(n), sign = n[a] >= 0 ? 1 : -1;
  const [u, v] = [(a + 1) % 3, (a + 2) % 3];
  const flat = f.map((i) => new Vector2(P[i * 3 + u] * sign, P[i * 3 + v]));
  return ShapeUtils.triangulateShape(flat, []);
}

/** Texture U follows the grain axis (the part's longest side), like render3d/materials/uv.ts. */
function boxUV(p: number[], n: number[], grain: Axis): [number, number] {
  const face = dominant(n);
  const [a, b] = ([0, 1, 2] as Axis[]).filter((x) => x !== face);
  return a === grain || b !== grain ? [p[a], p[b]] : [p[b], p[a]];
}

function dominant(n: number[]): Axis {
  const [x, y, z] = n.map(Math.abs);
  return y >= x && y >= z ? 1 : x >= z ? 0 : 2;
}

function newell(P: number[], f: number[]): number[] {
  const n = [0, 0, 0];
  f.forEach((v, i) => {
    const w = f[(i + 1) % f.length];
    for (let c = 0; c < 3; c++) {
      const u = (c + 1) % 3, t = (c + 2) % 3;
      n[c] += (P[v * 3 + u] - P[w * 3 + u]) * (P[v * 3 + t] + P[w * 3 + t]);
    }
  });
  return n;
}

function area(P: number[], a: number, b: number, c: number): number {
  const v = (i: number, j: number) => [0, 1, 2].map((k) => P[j * 3 + k] - P[i * 3 + k]);
  return Math.hypot(...cross(v(a, b), v(a, c)));
}

const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Per-corner normals: averages the faces around a point that meet at less than `smoothAngle` degrees,
 * weighted by face area so large flat faces stay flat next to small bevels.
 */
export function smoothNormals(positions: number[], smoothAngle: number): Float32Array {
  const count = positions.length / 9;
  const faceN = new Float32Array(count * 3); // length = 2 x area
  const unit = new Float32Array(count * 3);
  const around = new Map<string, number[]>();
  for (let i = 0; i < count; i++) {
    const o = i * 9, p = positions;
    const n = cross(
      [p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]],
      [p[o + 6] - p[o], p[o + 7] - p[o + 1], p[o + 8] - p[o + 2]],
    );
    const l = Math.hypot(...n) || 1;
    for (let c = 0; c < 3; c++) {
      faceN[i * 3 + c] = n[c];
      unit[i * 3 + c] = n[c] / l;
      const key = pointKey(p[o + c * 3], p[o + c * 3 + 1], p[o + c * 3 + 2]);
      const list = around.get(key);
      if (list) list.push(i);
      else around.set(key, [i]);
    }
  }
  const limit = Math.cos((smoothAngle * Math.PI) / 180);
  const out = new Float32Array(positions.length);
  for (let i = 0; i < count; i++)
    for (let c = 0; c < 3; c++) {
      const o = i * 9 + c * 3;
      let x = 0, y = 0, z = 0;
      for (const j of around.get(pointKey(positions[o], positions[o + 1], positions[o + 2]))!) {
        const dot = unit[i * 3] * unit[j * 3] + unit[i * 3 + 1] * unit[j * 3 + 1] + unit[i * 3 + 2] * unit[j * 3 + 2];
        if (dot < limit) continue;
        x += faceN[j * 3];
        y += faceN[j * 3 + 1];
        z += faceN[j * 3 + 2];
      }
      const l = Math.hypot(x, y, z) || 1;
      out[o] = x / l;
      out[o + 1] = y / l;
      out[o + 2] = z / l;
    }
  return out;
}
