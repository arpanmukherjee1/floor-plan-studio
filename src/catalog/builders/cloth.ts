import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { folds, creases, noise } from './noise';
import { curvedPipe, gridBox, lathe, type P3 } from './shapes';

/** Soft things: cushions, pillows and draped cloth. Metres, centred unless noted. */

interface CushionOptions {
  radius?: number;
  /** Extra height in the middle of the top, m. */
  crown?: number;
  /** Size of the wrinkles, m. */
  wrinkle?: number;
  seed?: number;
}

/** Upholstery foam: a rounded block that bulges a little and is never quite flat. */
export function cushion(w: number, h: number, d: number, { radius = 0.045, crown = 0.015, wrinkle = 0.003, seed = 1 }: CushionOptions = {}): BufferGeometry {
  const r = Math.min(radius, Math.min(w, h, d) / 2 - 0.001);
  const g = gridBox(w, h, d, 0.022);
  const pos = g.attributes.position;
  const p = new Vector3(), core = new Vector3(), dir = new Vector3();
  const inner = new Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    core.copy(p).clamp(inner.clone().negate(), inner);
    dir.subVectors(p, core);
    if (dir.lengthSq() > 0) p.copy(core).addScaledVector(dir.normalize(), r);
    const [x, y, z] = [(p.x / w) * 2, (p.y / h) * 2, (p.z / d) * 2];
    const bulge = (a: number, b: number) => Math.max(0, 1 - a ** 4) * Math.max(0, 1 - b ** 4);
    p.y += y * crown * bulge(x, z);
    p.x += x * crown * 0.5 * bulge(y, z);
    p.z += z * crown * 0.5 * bulge(x, y);
    const n = folds(p.x * 7 + seed * 13, p.z * 7 + p.y * 9 + seed * 5) * wrinkle;
    p.addScaledVector(dir.lengthSq() > 0 ? dir : p.clone().normalize(), n);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Round seat pad: superellipse section with a raised middle. */
export function roundCushion(r: number, h: number, crown = 0.02): BufferGeometry {
  const half = Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * Math.PI - Math.PI / 2;
    const f = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p;
    const x = f(Math.cos(a), 0.35) * r;
    return [x, (f(Math.sin(a), 0.6) * h) / 2 + (a > 0 ? crown * (1 - (x / r) ** 2) : 0)] as const;
  });
  return lathe(half, 72);
}

/** Cord sewn round the edge of a cushion, lying flat at y = 0. */
export function piping(w: number, d: number, corner: number, r = 0.005): BufferGeometry {
  const pts: P3[] = [];
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]] as const)
    for (const a of [0, 30, 60, 90]) {
      const t = ((a0 + a) * Math.PI) / 180;
      pts.push([sx * (w / 2 - corner) + Math.cos(t) * corner, 0, sz * (d / 2 - corner) + Math.sin(t) * corner]);
    }
  return curvedPipe(pts, r, true, 8);
}

/** Filled pillow lying flat: thick middle, thin seam, pointed corners, pulls running in from them. */
export function pillow(w: number, h: number, d: number, seed = 1, slump = 0): BufferGeometry {
  const n = 40;
  const shape = (u: number, v: number, side: number): Vector3 => {
    const [au, av] = [Math.abs(u), Math.abs(v)];
    const fill = ((1 - au ** 2.6) * (1 - av ** 2.6)) ** 0.42;
    const pull = 1 - 0.055 * (1 - av ** 2) * au ** 3;
    const pullZ = 1 - 0.07 * (1 - au ** 2) * av ** 3;
    const edge = Math.max(au, av);
    const wrinkle = (creases(u * 2.2 + seed * 7, v * 2.2 + seed * 3 + side) - 0.5) * 0.12 * (0.35 + edge) + noise(u * 5 + seed, v * 5) * 0.03;
    return new Vector3(
      (u * pull * w) / 2,
      side * (h / 2) * fill * (1 + wrinkle) - slump * u * u,
      (v * pullZ * d) / 2,
    );
  };
  const top = surface(n, n, (i, j) => shape(bias(i), bias(j), 1));
  const bottom = surface(n, n, (i, j) => shape(bias(i), bias(j), -1), true);
  return joinSurfaces([top, bottom]);
}

/** 0..1 -> -1..1 with more samples near the seams, where the pillow curves most. */
const bias = (t: number) => Math.sin((t - 0.5) * Math.PI);

/**
 * Sheet of cloth with real thickness and a rolled hem. `at(u, v)` gives its middle surface for u, v in 0..1,
 * with u × v pointing down (away from the visible side).
 */
export function sheet(nu: number, nv: number, thickness: number, at: (u: number, v: number) => Vector3): BufferGeometry {
  const grid = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => at(i / nu, j / nv)));
  const normal = (i: number, j: number) => {
    const du = grid[Math.min(nu, i + 1)][j].clone().sub(grid[Math.max(0, i - 1)][j]);
    const dv = grid[i][Math.min(nv, j + 1)].clone().sub(grid[i][Math.max(0, j - 1)]);
    return dv.cross(du).normalize();
  };
  const side = (s: number) => (iu: number, jv: number) => {
    const [i, j] = [Math.round(iu * nu), Math.round(jv * nv)];
    const p = grid[i][j];
    const rim = Math.min(i, nu - i, j, nv - j);
    const t = (thickness / 2) * (rim === 0 ? 0 : rim === 1 ? 0.8 : 1);
    return p.clone().addScaledVector(normal(i, j), s * t);
  };
  return joinSurfaces([surface(nu, nv, side(1)), surface(nu, nv, side(-1), true)]);
}

interface DrapeOptions {
  /** Bed or table top the cloth lies on: half width and the z of its foot end. */
  halfWidth: number;
  foot: number;
  /** Cloth extents on top, z from `head`. */
  head: number;
  dropSide: number;
  dropFoot: number;
  top: number;
  thickness: number;
  /** Height of the puffs on top, m. */
  puff?: number;
  /** Layers with the same seed fold alike, so one can lie on another. */
  seed?: number;
}

/** Duvet or throw lying on a bed and hanging over the sides and foot. */
export function drape(o: DrapeOptions): BufferGeometry {
  const { halfWidth, foot, head, dropSide, dropFoot, top, thickness, puff = 0.02, seed = 1 } = o;
  const roll = 0.06;
  const [uMax, vMax] = [halfWidth + dropSide, foot + dropFoot];
  const cell = 0.022;
  return sheet(Math.round((2 * uMax) / cell), Math.round((vMax - head) / cell), thickness, (u, v) => {
    const sx = (u * 2 - 1) * uMax;
    const sz = head + v * (vMax - head);
    const [ox, oz] = [Math.max(0, Math.abs(sx) - halfWidth), dropFoot > 0 ? Math.max(0, sz - foot) : 0];
    const reach = Math.hypot(ox, oz);
    const over = (ox ** 4 + oz ** 4) ** 0.25; // rounds off the corners, which would hang in points
    const p = new Vector3(Math.sign(sx) * Math.min(Math.abs(sx), halfWidth), top, oz > 0 ? foot : sz);
    const along = ox > oz ? sz : sx;
    if (over > 0) {
      const a = Math.min(over / roll, Math.PI / 2);
      const down = roll * (1 - Math.cos(a)) + Math.max(0, over - (roll * Math.PI) / 2);
      const hang = Math.min(1, over / 0.3);
      // cloth gathers into vertical folds the further it hangs
      const wave = (folds(along * 5 + seed * 3, over * 0.9 + seed) * 0.045 + Math.sin(along * 19 + noise(along * 2, seed) * 4) * 0.012) * hang;
      const out = roll * Math.sin(a) + wave + down * 0.05;
      p.x += (Math.sign(sx) * ox * out) / reach;
      p.z += (oz * out) / reach;
      p.y -= down;
    }
    const onTop = Math.max(0, 1 - over / 0.12);
    p.y += onTop * puff * (folds(sx * 3.2 + seed, sz * 3.2) + (creases(sx * 2 - seed, sz * 1.6 + seed) - 0.6) * 0.7 + (creases(sx * 4.5 + sz * 2, sz * 4 - seed) - 0.6) * 0.3);
    return p;
  });
}

/** Rows of (nu+1) × (nv+1) points as a welded, smooth-shaded surface. */
function surface(nu: number, nv: number, at: (u: number, v: number) => Vector3, flip = false): BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) positions.push(...at(i / nu, j / nv).toArray());
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1;
      index.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  return g;
}

/** Joins surfaces that share their rim, smoothing the shading across it. */
function joinSurfaces(parts: BufferGeometry[]): BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  const seen = new Map<string, number>();
  for (const g of parts) {
    const pos = g.attributes.position;
    const map = Array.from({ length: pos.count }, (_, i) => {
      const xyz = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      const key = xyz.map((v) => Math.round(v * 1e5)).join();
      let k = seen.get(key);
      if (k === undefined) {
        seen.set(key, (k = positions.length / 3));
        positions.push(...xyz);
      }
      return k;
    });
    for (const i of g.index!.array) index.push(map[i]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
