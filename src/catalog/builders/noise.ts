/** Deterministic smooth noise for folds and wear: the same item always looks the same. */

/** Repeatable 0..1 value for an integer seed. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
}

const lattice = (x: number, y: number) => hash(x * 57.31 + y * 113.97) * 2 - 1;
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth noise in -1..1 with features about one unit wide. */
export function noise(x: number, y: number): number {
  const [xi, yi] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [ease(x - xi), ease(y - yi)];
  const top = lattice(xi, yi) * (1 - u) + lattice(xi + 1, yi) * u;
  const bottom = lattice(xi, yi + 1) * (1 - u) + lattice(xi + 1, yi + 1) * u;
  return top * (1 - v) + bottom * v;
}

/** Two octaves: big lazy shapes plus smaller ones. */
export const folds = (x: number, y: number): number => noise(x, y) * 0.7 + noise(x * 2.3 + 9, y * 2.3 - 4) * 0.3;

/** Soft-edged creases: narrow valleys between broad swells, 0..1. */
export const creases = (x: number, y: number): number => 1 - Math.sqrt(Math.abs(folds(x, y)) + 0.002);
