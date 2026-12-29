import type { Vec2, Vec3 } from '../../types/model';
import { boxCage, type Cage } from '../../geometry/subdivide';
import { filletPolyline, insetLoop, signedArea } from './profile';
import { VertexPool, cleanLoop, type Surface } from './surface';

/** Finished (non-subdivided) solids: rounded box, turned shapes, extruded outlines. Sizes in metres. */

export function boxSurface(size: Vec3, bevel: number): Surface {
  const h = [size.x / 2, size.y / 2, size.z / 2];
  const r = Math.min(bevel, ...h);
  if (r < 1e-4) return { ...boxCage(size.x, size.y, size.z), smoothAngle: 1 };
  const segs = r < 0.003 ? 1 : r < 0.012 ? 2 : r < 0.05 ? 4 : 6; // per 45 degrees
  // along each axis: arc at the low corner, then arc at the high corner
  const steps = Array.from({ length: 2 * (segs + 1) }, (_, i) => {
    const high = i > segs;
    const a = high ? (i - segs - 1) / segs : i / segs - 1; // -1..0 | 0..1
    return { side: high ? 1 : -1, tan: Math.tan((a * Math.PI) / 4) };
  });
  const pool = new VertexPool();
  const faces: number[][] = [];
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const sign of [1, -1]) {
      const grid = steps.map((su) =>
        steps.map((sv) => {
          const l = Math.hypot(1, su.tan, sv.tan);
          const p = [0, 0, 0];
          p[axis] = sign * (h[axis] - r + r / l);
          p[u] = su.side * (h[u] - r) + (r * su.tan) / l;
          p[v] = sv.side * (h[v] - r) + (r * sv.tan) / l;
          return pool.add(p[0], p[1], p[2]);
        }),
      );
      for (let i = 0; i + 1 < steps.length; i++)
        for (let j = 0; j + 1 < steps.length; j++) {
          const loop = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]];
          const clean = cleanLoop(sign > 0 ? loop : loop.reverse());
          if (clean) faces.push(clean.loop);
        }
    }
  }
  return { positions: pool.positions, faces, smoothAngle: 80 };
}

/**
 * Turn a (radius, height) silhouette around Y. The outside is on the right when walking the profile
 * upwards. `squash` scales Z for oval shapes. `along` makes wood grain follow the profile (legs)
 * instead of the circumference (discs).
 */
export function latheSurface(profile: Vec2[], opts: { segments?: number; squash?: number; along?: boolean; closed?: boolean } = {}): Surface {
  const { squash = 1, along = true, closed = false } = opts;
  const maxR = Math.max(...profile.map((p) => p.x), 1e-4);
  const segments = opts.segments ?? Math.max(24, Math.min(96, Math.round(24 + maxR * 160)));
  const pool = new VertexPool();
  const ring = closed ? [...profile, profile[0]] : profile;
  const rows = ring.map((p) =>
    Array.from({ length: segments + 1 }, (_, k) => {
      const a = ((k % segments) / segments) * 2 * Math.PI;
      // the texture seam (k = 0) sits at the back, -Z
      return pool.add(-Math.sin(a) * p.x, p.y, -Math.cos(a) * p.x * squash);
    }),
  );
  const faces: number[][] = [];
  const uvs: number[][] = [];
  let run = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    const a = ring[i], b = ring[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const flat = Math.abs(b.x - a.x) > Math.abs(b.y - a.y) * 1.2; // discs and rims: project from above
    for (let k = 0; k < segments; k++) {
      const loop = [rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]];
      const uv = loop.flatMap((id, c) => {
        if (flat) return [pool.positions[id * 3], pool.positions[id * 3 + 2]];
        const around = ((c === 1 || c === 2 ? k + 1 : k) / segments) * 2 * Math.PI * maxR;
        const up = c < 2 ? run : run + len;
        return along ? [up, around] : [around, up];
      });
      const clean = cleanLoop(loop, uv);
      if (clean) {
        faces.push(clean.loop);
        uvs.push(clean.uv!);
      }
    }
    run += len;
  }
  return { positions: pool.positions, faces, uvs, smoothAngle: 42 };
}

export function cylinderSurface(size: Vec3, bevel: number, topRadius = 1): Surface {
  const r = size.x / 2, h = size.y / 2;
  const top = topRadius > 0 ? [{ x: r * topRadius, y: h }] : [];
  const line = [{ x: 0, y: -h }, { x: r, y: -h }, ...top, { x: 0, y: h }];
  const profile = filletPolyline(line, Math.min(bevel, r * 0.98), false, bevel > 0.012 ? 6 : 3);
  return latheSurface(profile, { squash: size.z / size.x, along: size.y >= size.x });
}

export function sphereSurface(size: Vec3): Surface {
  const n = 28;
  const profile = Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n - 0.5) * Math.PI;
    return { x: i === 0 || i === n ? 0 : (Math.cos(a) * size.x) / 2, y: (Math.sin(a) * size.y) / 2 };
  });
  return latheSurface(profile, { squash: size.z / size.x, segments: 48, along: false });
}

/** Ring lying flat: size.x / size.z = outside, size.y = tube thickness. */
export function torusSurface(size: Vec3): Surface {
  const tube = Math.min(size.y / 2, size.x / 4), ring = size.x / 2 - tube;
  const n = 20;
  const profile = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    return { x: ring + Math.cos(a) * tube, y: (Math.sin(a) * size.y) / 2 };
  });
  return latheSurface(profile, { squash: size.z / size.x, closed: true, along: false, segments: 72 });
}

/** Push an outline drawn in XY (metres) through `depth` along Z, with rounded front and back edges. */
export function extrudeSurface(outline: Vec2[], depth: number, bevel: number): Surface {
  const loop = signedArea(outline) < 0 ? [...outline].reverse() : outline;
  const n = loop.length;
  const r = Math.max(0, Math.min(bevel, depth / 2));
  const segs = r < 1e-4 ? 0 : r < 0.004 ? 2 : 4;
  const rings: { z: number; pts: Vec2[] }[] = [];
  for (const side of [-1, 1])
    for (let k = 0; k <= segs; k++) {
      const a = ((side < 0 ? k : segs - k) / (segs || 1)) * (Math.PI / 2); // 0 = cap, 90 = side wall
      const inset = segs ? r * (1 - Math.sin(a)) : 0;
      const z = side * (depth / 2 - (segs ? r * (1 - Math.cos(a)) : 0));
      rings.push({ z, pts: inset > 0 ? insetLoop(loop, inset) : loop });
    }
  const positions = rings.flatMap(({ z, pts }) => pts.flatMap((p) => [p.x, p.y, z]));
  const faces: number[][] = [];
  const uvs: number[][] = [];
  const xs = loop.map((p) => p.x), ys = loop.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const tall = h > w, deep = depth > Math.max(w, h); // grain follows the longest side
  const run = [0];
  loop.forEach((p, i) => run.push(run[i] + Math.hypot(loop[(i + 1) % n].x - p.x, loop[(i + 1) % n].y - p.y)));
  for (let s = 0; s + 1 < rings.length; s++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push([s * n + i, s * n + j, (s + 1) * n + j, (s + 1) * n + i]);
      const [z0, z1] = [rings[s].z, rings[s + 1].z];
      uvs.push(deep ? [z0, run[i], z0, run[i + 1], z1, run[i + 1], z1, run[i]] : [run[i], z0, run[i + 1], z0, run[i + 1], z1, run[i], z1]);
    }
  const cap = (ring: number, front: boolean) => {
    const ids = Array.from({ length: n }, (_, i) => ring * n + i);
    faces.push(front ? ids : ids.reverse());
    uvs.push(faces[faces.length - 1].flatMap((id) => {
      const x = positions[id * 3], y = positions[id * 3 + 1];
      return tall ? [y, x] : [x, y];
    }));
  };
  cap(0, false);
  cap(rings.length - 1, true);
  return { positions, faces, uvs, smoothAngle: segs === 2 ? 50 : 40 };
}

// ---------------------------------------------------------------------------
// Low-poly cages for the subdivided version of the basic shapes
// ---------------------------------------------------------------------------

/** Box cage with support loops `hold` away from every edge, so subdivision rounds only that much. */
export function heldBoxCage(size: Vec3, hold: number): Cage {
  const cuts = [size.x, size.y, size.z].map((s) => {
    const h = s / 2, k = h - Math.min(hold, h * 0.9);
    return hold > 0 && k < h ? [-h, -k, k, h] : [-h, h];
  });
  const pool = new VertexPool();
  const faces: number[][] = [];
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const sign of [1, -1])
      for (let i = 0; i + 1 < cuts[u].length; i++)
        for (let j = 0; j + 1 < cuts[v].length; j++) {
          const loop = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => {
            const p = [0, 0, 0];
            p[axis] = (sign * [size.x, size.y, size.z][axis]) / 2;
            p[u] = cuts[u][a];
            p[v] = cuts[v][b];
            return pool.add(p[0], p[1], p[2]);
          });
          faces.push(sign > 0 ? loop : loop.reverse());
        }
  }
  return { positions: pool.positions, faces };
}

/** Quad cage around a profile; the ends are closed with one polygon when they have a radius. */
export function turnedCage(profile: Vec2[], segments: number, squash: number, closed = false): Cage {
  const pool = new VertexPool();
  const rows = profile.map((p) =>
    Array.from({ length: segments }, (_, k) => {
      const a = ((k + 0.5) / segments) * 2 * Math.PI;
      return pool.add(-Math.sin(a) * p.x, p.y, -Math.cos(a) * p.x * squash);
    }),
  );
  const faces: number[][] = [];
  const spans = closed ? rows.length : rows.length - 1;
  for (let i = 0; i < spans; i++)
    for (let k = 0; k < segments; k++) {
      const a = rows[i], b = rows[(i + 1) % rows.length], l = (k + 1) % segments;
      const clean = cleanLoop([a[k], a[l], b[l], b[k]]);
      if (clean) faces.push(clean.loop);
    }
  if (!closed) {
    if (profile[0].x > 0) faces.push([...rows[0]].reverse());
    if (profile[profile.length - 1].x > 0) faces.push([...rows[rows.length - 1]]);
  }
  return { positions: pool.positions, faces };
}

