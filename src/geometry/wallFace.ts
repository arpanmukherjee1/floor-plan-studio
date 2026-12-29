/**
 * Splits a rectangle with rectangular holes into a grid of cells. Used for wall faces around openings
 * and door leaves around panels. A shared grid means no T-vertices, so no light leaks between cells.
 */

export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface FaceGrid {
  /** Solid cells. `ix` is the column: 0 at the left end. */
  cells: (Rect & { ix: number })[];
  /** Hole edges, for reveals. `nx, ny` points into the hole. */
  edges: { x0: number; y0: number; x1: number; y1: number; nx: number; ny: number }[];
}

const EPS = 1e-4;

function breaks(lo: number, hi: number, values: number[]): number[] {
  const sorted = [lo, ...values.filter((v) => v > lo + EPS && v < hi - EPS), hi].sort((a, b) => a - b);
  return sorted.filter((v, i) => i === 0 || v - sorted[i - 1] > EPS);
}

export function faceGrid(face: Rect, holes: Rect[]): FaceGrid {
  const xs = breaks(face.x0, face.x1, holes.flatMap((h) => [h.x0, h.x1]));
  const ys = breaks(face.y0, face.y1, holes.flatMap((h) => [h.y0, h.y1]));
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const open = (i: number, j: number) => {
    const x = (xs[i] + xs[i + 1]) / 2;
    const y = (ys[j] + ys[j + 1]) / 2;
    return holes.some((h) => x > h.x0 && x < h.x1 && y > h.y0 && y < h.y1);
  };
  const grid: FaceGrid = { cells: [], edges: [] };
  if (face.x1 - face.x0 < EPS || face.y1 - face.y0 < EPS) return grid;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const [x0, x1, y0, y1] = [xs[i], xs[i + 1], ys[j], ys[j + 1]];
      if (!open(i, j)) {
        grid.cells.push({ x0, x1, y0, y1, ix: i });
        continue;
      }
      if (i > 0 && !open(i - 1, j)) grid.edges.push({ x0, y0, x1: x0, y1, nx: 1, ny: 0 });
      if (i < nx - 1 && !open(i + 1, j)) grid.edges.push({ x0: x1, y0, x1, y1, nx: -1, ny: 0 });
      if (j > 0 && !open(i, j - 1)) grid.edges.push({ x0, y0, x1, y1: y0, nx: 0, ny: 1 });
      if (j < ny - 1 && !open(i, j + 1)) grid.edges.push({ x0, y0: y1, x1, y1, nx: 0, ny: -1 });
    }
  return grid;
}

/** Parts of [from, to] not covered by the gaps. */
export function subtractSpans(from: number, to: number, gaps: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let cursor = from;
  for (const [g0, g1] of [...gaps].sort((a, b) => a[0] - b[0])) {
    if (g0 > cursor + EPS) out.push([cursor, Math.min(g0, to)]);
    cursor = Math.max(cursor, g1);
    if (cursor >= to) return out;
  }
  if (cursor < to - EPS) out.push([cursor, to]);
  return out;
}
