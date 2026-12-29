import type { Surface } from './surface';

/** Folds in upholstery: moves the points of a dense surface along their normals. Repeatable per seed. */
export function wrinkled(surface: Surface, depth: number, seed: number): Surface {
  const P = surface.positions;
  const N = new Float64Array(P.length);
  for (const f of surface.faces)
    for (let i = 0; i < f.length; i++) {
      const a = f[i] * 3, b = f[(i + 1) % f.length] * 3;
      // Newell's normal, area weighted
      const n = [0, 1, 2].map((k) => {
        const u = (k + 1) % 3, v = (k + 2) % 3;
        return (P[a + u] - P[b + u]) * (P[a + v] + P[b + v]);
      });
      for (const v of f) for (let k = 0; k < 3; k++) N[v * 3 + k] += n[k];
    }
  const positions = P.slice();
  for (let v = 0; v < P.length; v += 3) {
    const l = Math.hypot(N[v], N[v + 1], N[v + 2]) || 1;
    const h = folds(P[v], P[v + 1], P[v + 2], seed) * depth;
    for (let k = 0; k < 3; k++) positions[v + k] += (N[v + k] / l) * h;
  }
  return { ...surface, positions };
}

/** About -1..0.6: broad sag plus narrow valleys that wander across it. */
function folds(x: number, y: number, z: number, s: number): number {
  const sag = noise(x * 4.5, y * 4.5, z * 4.5, s);
  const bend = 0.16 * noise(x * 3, y * 3, z * 3, s + 7);
  const a = noise(x * 9 + bend * 12, y * 9, z * 3.5 + bend * 6, s + 13);
  const b = noise(x * 3.5 + bend * 8, y * 9, z * 10 - bend * 9, s + 29);
  const valley = (n: number) => Math.exp(-n * n * 16);
  return 0.7 * sag - 0.5 * valley(a) - 0.4 * valley(b);
}

/** Smooth value noise, -1..1. */
function noise(x: number, y: number, z: number, seed: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const [u, v, w] = [ease(x - i), ease(y - j), ease(z - k)];
  const at = (a: number, b: number, c: number) => {
    let h = Math.imul(i + a, 374761393) ^ Math.imul(j + b, 668265263) ^ Math.imul(k + c, 1274126177) ^ Math.imul(seed, 1103515245);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const row = (b: number, c: number) => mix(at(0, b, c), at(1, b, c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
}
