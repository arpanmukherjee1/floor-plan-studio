import type { OpeningKind } from '../../types/model';
import { dot } from '../../geometry/vec';
import type { SurfaceSamples } from './surfaceSamples';
import type { FoundWall } from './walls';

/**
 * Finds doors and windows as rectangular holes in a wall's scanned surface. A hole hidden behind furniture is
 * "unknown", not an opening, and depth readings that passed through a hole are counted as proof.
 */

export interface FoundOpening {
  wall: FoundWall;
  kind: OpeningKind;
  /** Extent along the wall axis and in height. */
  from: number;
  to: number;
  bottom: number;
  top: number;
  confidence: number;
}

const CELL = 0.05;
const ON_FACE = 0.045; // samples this close belong to the wall face
const HIDING_DEPTH = 0.75; // things up to this far in front can hide the wall

const enum Cell {
  Hole,
  Wall,
  Hidden,
}

interface CellGrid {
  from: number;
  columns: number;
  rows: number;
  cell: Uint8Array;
}

/** @param sightLines camera/hit pairs in the same space as the samples */
export function findOpenings(samples: SurfaceSamples, walls: FoundWall[], ceiling: number, sightLines?: Float32Array): FoundOpening[] {
  return walls.flatMap((wall) => {
    const grid = wallGrid(samples, wall, ceiling);
    return holeBoxes(grid).flatMap((box) => classify(wall, grid, box, ceiling, sightLines) ?? []);
  });
}

/** What each 5 cm patch of a wall looks like, combined over the sides it was seen from. */
function wallGrid(samples: SurfaceSamples, wall: FoundWall, ceiling: number): CellGrid {
  const from = Math.floor(wall.from / CELL) * CELL;
  const columns = Math.ceil((wall.to - from) / CELL);
  const rows = Math.floor(Math.min(ceiling, 3) / CELL);
  const sides = ([1, -1] as const).flatMap((side) => {
    const faces = wall.faces.filter((f) => Math.sign(dot(f.normal, wall.normal)) === side);
    return faces.length ? [sideGrid(samples, wall, side, faces, { from, columns, rows })] : [];
  });
  const cell = new Uint8Array(columns * rows);
  for (let i = 0; i < cell.length; i++) {
    const seen = sides.map((s) => s[i]);
    cell[i] = seen.includes(Cell.Wall) ? Cell.Wall : seen.includes(Cell.Hole) ? Cell.Hole : Cell.Hidden;
  }
  return { from, columns, rows, cell: fillSpecks(cell, columns, rows) };
}

function sideGrid(
  { count, position: P, normal: N }: SurfaceSamples,
  wall: FoundWall,
  side: 1 | -1,
  faces: FoundWall['faces'],
  { from, columns, rows }: Omit<CellGrid, 'cell'>,
): Uint8Array {
  // on the wall's axes: does this side's face cover column c, and at which distance does it lie?
  const flips = faces.map((f) => Math.sign(dot(f.along, wall.along)));
  const faceAt = Array.from({ length: columns }, (_, c) => {
    const u = from + (c + 0.5) * CELL;
    const k = faces.findIndex((f, i) => u * flips[i] > f.from - 0.02 && u * flips[i] < f.to + 0.02);
    return k < 0 ? null : faces[k].d;
  });
  const solid = new Uint16Array(columns * rows);
  const inFront = new Uint16Array(columns * rows);
  for (let i = 0; i < count; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const c = Math.floor((x * wall.along.x + z * wall.along.y - from) / CELL);
    const r = Math.floor(y / CELL);
    if (c < 0 || c >= columns || r < 0 || r >= rows) continue;
    const d = faceAt[c];
    if (d === null) continue;
    const h = (x * wall.normal.x + z * wall.normal.y) * side - d; // >0 inside the room
    if (Math.abs(h) < ON_FACE) {
      if ((N[i * 3] * wall.normal.x + N[i * 3 + 2] * wall.normal.y) * side > 0.5) solid[r * columns + c]++;
    } else if (h > 0 && h < HIDING_DEPTH && y > 0.08) inFront[r * columns + c]++;
  }
  return Uint8Array.from(solid, (n, i) =>
    faceAt[i % columns] === null ? Cell.Wall : n > 0 ? Cell.Wall : inFront[i] > 0 ? Cell.Hidden : Cell.Hole,
  );
}

/** Single empty patches inside a wall are scan noise. */
function fillSpecks(cell: Uint8Array, columns: number, rows: number): Uint8Array {
  const out = cell.slice();
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) {
      if (cell[r * columns + c] === Cell.Wall) continue;
      let walls = 0;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if ((dr || dc) && (rr < 0 || cc < 0 || rr >= rows || cc >= columns || cell[rr * columns + cc] === Cell.Wall)) walls++;
        }
      if (walls >= 6) out[r * columns + c] = Cell.Wall;
    }
  return out;
}

interface HoleBox {
  c0: number;
  c1: number; // exclusive
  r0: number;
  r1: number;
}

/** Connected holes, trimmed to the rectangle they mostly fill. */
function holeBoxes({ columns, rows, cell }: CellGrid): HoleBox[] {
  const seen = new Uint8Array(cell.length);
  const boxes: HoleBox[] = [];
  for (let start = 0; start < cell.length; start++) {
    if (seen[start] || cell[start] !== Cell.Hole) continue;
    const stack = [start];
    seen[start] = 1;
    const members: number[] = [];
    while (stack.length) {
      const i = stack.pop()!;
      members.push(i);
      const c = i % columns;
      for (const o of [c > 0 ? i - 1 : -1, c < columns - 1 ? i + 1 : -1, i - columns, i + columns])
        if (o >= 0 && o < cell.length && !seen[o] && cell[o] === Cell.Hole) {
          seen[o] = 1;
          stack.push(o);
        }
    }
    if (members.length * CELL * CELL > 0.12) boxes.push(trim(members, columns));
  }
  return boxes;
  function trim(members: number[], cols: number): HoleBox {
    const inside = new Set(members);
    const cs = members.map((i) => i % cols);
    const rs = members.map((i) => Math.floor(i / cols));
    const min = (v: number[]) => v.reduce((a, b) => Math.min(a, b));
    const max = (v: number[]) => v.reduce((a, b) => Math.max(a, b));
    const b: HoleBox = { c0: min(cs), c1: max(cs) + 1, r0: min(rs), r1: max(rs) + 1 };
    const column = (c: number) => fraction(b.r0, b.r1, (r) => inside.has(r * cols + c));
    const row = (r: number) => fraction(b.c0, b.c1, (c) => inside.has(r * cols + c));
    while (b.c1 - b.c0 > 4 && b.r1 - b.r0 > 4) {
      const edges = [
        { fill: column(b.c0), cut: () => b.c0++ },
        { fill: column(b.c1 - 1), cut: () => b.c1-- },
        { fill: row(b.r0), cut: () => b.r0++ },
        { fill: row(b.r1 - 1), cut: () => b.r1-- },
      ].sort((p, q) => p.fill - q.fill);
      if (edges[0].fill >= 0.5) break;
      edges[0].cut();
    }
    return b;
  }
}

function fraction(from: number, to: number, test: (i: number) => boolean): number {
  let n = 0;
  for (let i = from; i < to; i++) if (test(i)) n++;
  return n / Math.max(1, to - from);
}

function classify(wall: FoundWall, grid: CellGrid, b: HoleBox, ceiling: number, sightLines?: Float32Array): FoundOpening | null {
  const at = (r: number, c: number) => grid.cell[r * grid.columns + c];
  const from = grid.from + b.c0 * CELL;
  const to = grid.from + b.c1 * CELL;
  const bottom = b.r0 * CELL;
  const top = b.r1 * CELL;
  const width = to - from;
  const height = top - bottom;

  let kind: OpeningKind;
  if (bottom <= 0.2 && top > 1.7 && width >= 0.5) {
    const reachesCeiling = top > ceiling - 0.15;
    kind = reachesCeiling || (width > 1.3 && wall.measured) ? 'opening' : 'door';
  } else if (bottom > 0.2 && bottom < 1.7 && width >= 0.35 && height >= 0.35 && top < ceiling - 0.05) kind = 'window';
  else return null;

  // A real opening is framed by scanned wall; a spot nobody looked at usually is not.
  const frame = [
    fraction(b.r0, b.r1, (r) => b.c0 > 0 && at(r, b.c0 - 1) === Cell.Wall),
    fraction(b.r0, b.r1, (r) => b.c1 < grid.columns && at(r, b.c1) === Cell.Wall),
    fraction(b.c0, b.c1, (c) => b.r1 < grid.rows && at(b.r1, c) === Cell.Wall),
    ...(kind === 'window' ? [fraction(b.c0, b.c1, (c) => b.r0 > 0 && at(b.r0 - 1, c) === Cell.Wall)] : []),
  ];
  const framed = frame.reduce((s, f) => s + f, 0) / frame.length;
  const empty = fraction(b.r0 * grid.columns, b.r1 * grid.columns, (i) => {
    const c = i % grid.columns;
    return c >= b.c0 && c < b.c1 && grid.cell[i] === Cell.Hole;
  }) * (grid.columns / (b.c1 - b.c0));
  const through = sightLines ? countThrough(sightLines, wall, from, to, bottom, top) : 0;
  let confidence = 0.15 + 0.45 * framed + 0.2 * empty + 0.2 * Math.min(1, through / 8);
  // Something always shows through an open door. Windows look out on the sky, which gives no reading.
  if (sightLines && kind !== 'window' && through < 3) confidence *= 0.55;
  return framed < 0.45 ? null : { wall, kind, from, to, bottom: kind === 'window' ? bottom : 0, top, confidence };
}

/** Readings that went in one side of the hole and landed beyond the other. */
function countThrough(lines: Float32Array, wall: FoundWall, from: number, to: number, bottom: number, top: number): number {
  let n = 0;
  for (let i = 0; i < lines.length; i += 6) {
    const a = lines[i] * wall.normal.x + lines[i + 2] * wall.normal.y - wall.d;
    const b = lines[i + 3] * wall.normal.x + lines[i + 5] * wall.normal.y - wall.d;
    if (a * b >= 0 || Math.abs(b) < wall.thickness / 2 + 0.1) continue;
    const t = a / (a - b);
    const at = (k: number) => lines[i + k] + (lines[i + 3 + k] - lines[i + k]) * t;
    const u = at(0) * wall.along.x + at(2) * wall.along.y;
    if (u > from && u < to && at(1) > bottom && at(1) < top) n++;
  }
  return n;
}
