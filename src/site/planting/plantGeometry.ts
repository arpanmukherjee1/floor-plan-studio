import { type BufferGeometry, Vector3 } from 'three';
import { between, seeded, type Random } from '../geometry/random';
import { jitter, LeafBuilder, type LeafColor } from './leafBuilder';

/** Procedural border plants, each about its natural size with the origin at the soil. */

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Normal of a plant treated as a soft dome. */
const domeNormal = (at: Vector3, h: number) => v(at.x, Math.max(0.05, at.y - h * 0.2) + 0.12, at.z).normalize();

/** Arching stem or blade from the crown of the plant. */
function arch(r: Random, foot: number, height: number, reach: number, steps = 4): Vector3[] {
  const a = r() * Math.PI * 2;
  const f = r() * foot;
  const out: Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const d = f + reach * t ** 1.8;
    out.push(v(Math.cos(a) * d, height * (t - 0.28 * reach * t ** 3), Math.sin(a) * d));
  }
  return out;
}

export function lavender(): BufferGeometry {
  const r = seeded('lavender');
  const b = new LeafBuilder();
  const leaf: LeafColor = { h: 98, s: 17, l: 34 };
  for (let i = 0; i < 260; i++) {
    const p = arch(r, 0.1, between(r, 0.1, 0.24), between(r, 0.02, 0.2), 2);
    const dir = p[2].clone().sub(p[0]).normalize();
    b.leaf(p[1], dir, between(r, 0.05, 0.09), 0.008, domeNormal(p[1], 0.3), jitter(leaf, r, 0.6 + p[1].y * 2.4), r() * 3);
  }
  for (let i = 0; i < 70; i++) {
    const p = arch(r, 0.08, between(r, 0.3, 0.46), between(r, 0.03, 0.22), 3);
    const n = domeNormal(p[3], 0.45);
    b.blade(p, 0.004, n, jitter(leaf, r, 0.7), jitter(leaf, r, 1.1), 0.003);
    const dir = p[3].clone().sub(p[2]).normalize();
    for (let k = 0; k < 12; k++) {
      const at = p[3].clone().addScaledVector(dir, k * 0.0065);
      const out = v(between(r, -1, 1), 0.7, between(r, -1, 1)).normalize();
      b.leaf(at, out, 0.014, 0.011, n, jitter({ h: 262, s: 34, l: 44 }, r), r() * 3);
    }
  }
  return b.build();
}

/** Fountain grass: thin arching blades and pale plumes. */
export function fountainGrass(): BufferGeometry {
  const r = seeded('fountain');
  const b = new LeafBuilder();
  for (let i = 0; i < 230; i++) {
    const h = between(r, 0.4, 0.78);
    const p = arch(r, 0.07, h, between(r, 0.12, 0.5), 5);
    const dry = r() < 0.22;
    const c: LeafColor = dry ? { h: 46, s: 34, l: 50 } : { h: 80, s: 30, l: 36 };
    b.blade(p, 0.007, domeNormal(p[4], h), jitter(c, r, 0.45), jitter(c, r, 1.15));
  }
  for (let i = 0; i < 24; i++) {
    const h = between(r, 0.75, 1.0);
    const p = arch(r, 0.05, h, between(r, 0.12, 0.42), 4);
    const n = domeNormal(p[4], h);
    b.blade(p, 0.004, n, jitter({ h: 70, s: 25, l: 40 }, r), jitter({ h: 44, s: 30, l: 55 }, r), 0.003);
    const dir = p[4].clone().sub(p[3]).normalize();
    for (let k = 0; k < 34; k++) {
      const at = p[4].clone().addScaledVector(dir, (k / 34) * 0.13);
      const out = v(between(r, -1, 1), between(r, 0, 1), between(r, -1, 1)).addScaledVector(dir, 1.4).normalize();
      b.leaf(at, out, 0.035, 0.0035, n, jitter({ h: 38, s: 28, l: 68 }, r), r() * 3);
    }
  }
  return b.build();
}

/** Clipped box ball, 0.6 m across. */
export function boxBall(): BufferGeometry {
  const r = seeded('box');
  const b = new LeafBuilder();
  const c = v(0, 0.3, 0);
  for (let i = 0; i < 3600; i++) {
    const y = 1 - 2 * r();
    const a = r() * Math.PI * 2;
    const n = v(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
    const depth = between(r, 0.8, 1.02);
    const at = c.clone().addScaledVector(n, 0.3 * depth);
    if (at.y < 0) continue;
    const dir = n.clone().add(v(between(r, -0.9, 0.9), between(r, -0.5, 0.9), between(r, -0.9, 0.9))).normalize();
    const light = depth < 0.9 ? 0.45 : 0.85 + 0.25 * n.y;
    const lit = n.clone().addScaledVector(dir, 0.25).normalize();
    b.leaf(at, dir, between(r, 0.026, 0.038), 0.02, lit, jitter({ h: 98, s: 37, l: 25 }, r, light), r() * 3);
  }
  return b.build();
}

/** Coneflowers and daisies over a clump of leaves. */
export function flowers(petal: LeafColor, heart: LeafColor, seed: string): BufferGeometry {
  const r = seeded(seed);
  const b = new LeafBuilder();
  const green: LeafColor = { h: 96, s: 32, l: 29 };
  for (let i = 0; i < 170; i++) {
    const p = arch(r, 0.1, between(r, 0.06, 0.26), between(r, 0.03, 0.2), 2);
    const out = v(p[2].x, 0.06, p[2].z).normalize();
    b.leaf(p[1], out, between(r, 0.06, 0.12), 0.03, domeNormal(p[1], 0.3), jitter(green, r, 0.6 + p[1].y * 2.4), between(r, -0.5, 0.5));
  }
  for (let i = 0; i < 26; i++) {
    const p = arch(r, 0.09, between(r, 0.28, 0.5), between(r, 0.02, 0.17), 3);
    b.blade(p, 0.005, domeNormal(p[3], 0.5), jitter(green, r, 0.8), jitter(green, r, 1.2), 0.004);
    const top = p[3];
    const size = between(r, 0.026, 0.038);
    for (let k = 0; k < 13; k++) {
      const a = (k / 13) * Math.PI * 2;
      b.leaf(top, v(Math.cos(a), between(r, -0.25, 0.1), Math.sin(a)).normalize(), size, size * 0.42, v(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3).normalize(), jitter(petal, r), 0, 0.1);
    }
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4;
      b.leaf(top, v(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize(), 0.013, 0.01, v(0, 1, 0), jitter(heart, r), a);
    }
  }
  return b.build();
}

/** Low leafy carpet that hides the soil between bigger plants. */
export function groundCover(): BufferGeometry {
  const r = seeded('cover');
  const b = new LeafBuilder();
  for (let i = 0; i < 330; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 0.24;
    const at = v(Math.cos(a) * d, (0.09 - d * 0.2) * between(r, 0.2, 1), Math.sin(a) * d);
    const dir = v(Math.cos(a) + between(r, -1, 1), between(r, 0, 0.9), Math.sin(a) + between(r, -1, 1)).normalize();
    b.leaf(at, dir, between(r, 0.035, 0.065), 0.034, v(at.x, 0.4, at.z).normalize(), jitter({ h: 104, s: 30, l: 29 }, r, 0.55 + at.y * 5), r());
  }
  return b.build();
}

/** Handful of leaves growing along +Y; hedges are covered with these. */
export function hedgeSprig(): BufferGeometry {
  const r = seeded('sprig');
  const b = new LeafBuilder();
  for (let i = 0; i < 13; i++) {
    const at = v(between(r, -0.05, 0.05), between(r, -0.05, 0.015), between(r, -0.05, 0.05));
    const dir = v(between(r, -1, 1), between(r, 0, 1.1), between(r, -1, 1)).normalize();
    const n = v(dir.x * 0.4, 1, dir.z * 0.4).normalize();
    b.leaf(at, dir, between(r, 0.035, 0.055), 0.026, n, jitter({ h: 100, s: 36, l: 26 }, r, 0.75 + (at.y + 0.05) * 5), r() * 3);
  }
  return b.build();
}
