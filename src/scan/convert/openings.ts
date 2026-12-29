import type { OpeningKind } from '../../types/model';
import { dot } from '../../geometry/vec';
import type { SurfaceSamples } from './surfaceSamples';
import { percentile } from './wallFaces';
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
const DOOR_TOP = 2.05; // when the scan ends below it
const ON_FACE = 0.045; // samples this close belong to the wall face
const HIDING_DEPTH = 0.75; // things up to this far in front can hide the wall
const EYE = [1.3, 1.6] as const; // the phone looks down on what stands lower and up at what hangs higher

const enum Cell {
  Hole,
  Wall,
  Hidden,
  /** Outside the stretch that was seen from this side. */
  Unseen,
}

interface CellGrid {
  from: number;
  columns: number;
  rows: number;
  cell: Uint8Array;
}

/** @param sightLines camera/hit pairs in the same space as the samples */
export function findOpenings(samples: SurfaceSamples, walls: FoundWall[], ceiling: number, sightLines?: Float32Array): FoundOpening[] {
  return walls.filter((w) => w.faces.length).flatMap((wall) => {
    const sides = sideGrids(samples, wall, ceiling);
    const both = combine(sides);
    const found = holeBoxes(both).flatMap((box) => classify(samples, wall, both, box, ceiling, sightLines) ?? []);
    const shut = shutDoors(samples, wall, sides, ceiling).filter((d) => !found.some((f) => overlap(f, d) > 0.6));
    return [...found.filter((f) => !shut.some((d) => overlap(f, d) > 0)), ...shut];
  });
}

/** What each 5 cm patch of a wall looks like from either side. */
function sideGrids(samples: SurfaceSamples, wall: FoundWall, ceiling: number): CellGrid[] {
  const from = Math.floor(wall.from / CELL) * CELL;
  const columns = Math.ceil((wall.to - from) / CELL);
  const size = { from, columns, rows: Math.floor(Math.min(ceiling, 3) / CELL) };
  const cells = ([1, -1] as const).flatMap((side) => {
    const faces = wall.faces.filter((f) => Math.sign(dot(f.normal, wall.normal)) === side);
    return faces.length ? [sideGrid(samples, wall, side, faces, size)] : [];
  });
  // nobody looked above this height, so what is missing there is no hole
  const tops = Array.from({ length: columns }, (_, c) => {
    for (let r = size.rows - 1; r >= 0; r--) if (cells.some((cell) => cell[r * columns + c] === Cell.Wall)) return r + 1;
    return 0;
  });
  const rows = Math.max(1, percentile(tops.filter((t) => t > 0), 0.8));
  return cells.map((cell) => ({ from, columns, rows, cell: cell.slice(0, rows * columns) }));
}

/** Solid from one side is solid; otherwise a side that looked through it wins over one that saw nothing. */
function combine(sides: CellGrid[]): CellGrid {
  const { columns, rows, cell: first } = sides[0];
  const order = [Cell.Wall, Cell.Hole, Cell.Hidden];
  const cell = first.map((_, i) => order.find((c) => sides.some((s) => s.cell[i] === c)) ?? Cell.Wall);
  return { ...sides[0], cell: fillSpecks(cell, columns, rows) };
}

/** Shared length as a part of the second one's width. */
const overlap = (a: FoundOpening, b: FoundOpening) => Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from)) / (b.to - b.from);

/** A shut door is flush with the wall on one side but sits deep in its frame on the other. */
function shutDoors(samples: SurfaceSamples, wall: FoundWall, sides: CellGrid[], ceiling: number): FoundOpening[] {
  if (!wall.measured) return [];
  return sides.flatMap((side) =>
    holeBoxes(combine([side])).flatMap((box) => {
      const o = classify(samples, wall, side, box, ceiling);
      const doorSized = o?.kind === 'door' && o.to - o.from > 0.6 && o.to - o.from < 1.15 && o.top > 1.85 && o.top < 2.3;
      return doorSized ? [{ ...o, confidence: o.confidence * 0.8 }] : [];
    }),
  );
}

function sideGrid(
  { count, position: P, normal: N }: SurfaceSamples,
  wall: FoundWall,
  side: 1 | -1,
  faces: FoundWall['faces'],
  { from, columns, rows }: Omit<CellGrid, 'cell'>,
): Uint8Array {
  // distance of the face at column c: from the nearest stretch, or none beyond the ends of what this side showed
  const spans = faces.map((f) => {
    const flip = Math.sign(dot(f.along, wall.along));
    return { d: f.d, from: Math.min(f.from * flip, f.to * flip) - 0.02, to: Math.max(f.from * flip, f.to * flip) + 0.02 };
  });
  const [first, last] = [Math.min(...spans.map((s) => s.from)), Math.max(...spans.map((s) => s.to))];
  const faceAt = Array.from({ length: columns }, (_, c) => {
    const u = from + (c + 0.5) * CELL;
    if (u < first || u > last) return null;
    const gap = (s: (typeof spans)[number]) => Math.max(s.from - u, u - s.to, 0);
    return spans.reduce((a, b) => (gap(b) < gap(a) ? b : a)).d;
  });
  const solid = new Uint16Array(columns * rows);
  const inFront = new Uint16Array(columns * rows);
  const low = new Int16Array(columns).fill(-1); // highest row of what stands in front, and lowest of what hangs
  const high = new Int16Array(columns).fill(rows);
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
    } else if (h > 0 && h < HIDING_DEPTH && y > 0.08) {
      if (++inFront[r * columns + c] !== 2) continue; // a single one is noise
      if (y < EYE[0]) low[c] = Math.max(low[c], r);
      if (y > EYE[1]) high[c] = Math.min(high[c], r);
    }
  }
  return Uint8Array.from(solid, (n, i) => {
    const c = i % columns;
    const r = Math.floor(i / columns);
    if (faceAt[c] === null) return Cell.Unseen;
    return n > 0 ? Cell.Wall : inFront[i] > 0 || r <= low[c] || r >= high[c] ? Cell.Hidden : Cell.Hole;
  });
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
    // an open door leaf hides the edge of its own doorway
    const veiled = (c: number) => c >= 0 && c < cols && fraction(b.r0, b.r1, (r) => cell[r * cols + c] === Cell.Hidden) > 0.5;
    for (let k = 0; k < 3 && veiled(b.c0 - 1); k++) b.c0--;
    for (let k = 0; k < 3 && veiled(b.c1); k++) b.c1++;
    return b;
  }
}

function fraction(from: number, to: number, test: (i: number) => boolean): number {
  let n = 0;
  for (let i = from; i < to; i++) if (test(i)) n++;
  return n / Math.max(1, to - from);
}

/** The sides of a window opening, its frame or the pane: surface just behind the wall face on at least two edges. */
function hasReveal({ count, position: P }: SurfaceSamples, wall: FoundWall, o: Pick<FoundOpening, 'from' | 'to' | 'bottom' | 'top'>): boolean {
  const seen = new Uint16Array(4);
  for (let i = 0; i < count; i++) {
    const y = P[i * 3 + 1];
    if (y < o.bottom - 0.1 || y > o.top + 0.1) continue;
    const u = P[i * 3] * wall.along.x + P[i * 3 + 2] * wall.along.y;
    if (u < o.from - 0.1 || u > o.to + 0.1) continue;
    const behind = wall.thickness / 2 - Math.abs(P[i * 3] * wall.normal.x + P[i * 3 + 2] * wall.normal.y - wall.d);
    if (behind < 0.04 || behind > wall.thickness) continue;
    const gaps = [u - o.from, o.to - u, y - o.bottom, o.top - y];
    gaps.forEach((g, k) => Math.abs(g) < 0.1 && seen[k]++);
  }
  return seen.filter((n) => n > 12).length >= 2;
}

function classify(samples: SurfaceSamples, wall: FoundWall, grid: CellGrid, b: HoleBox, ceiling: number, sightLines?: Float32Array): FoundOpening | null {
  const at = (r: number, c: number) => grid.cell[r * grid.columns + c];
  const from = grid.from + b.c0 * CELL;
  const to = grid.from + b.c1 * CELL;
  const bottom = b.r0 * CELL;
  const cutOff = b.r1 === grid.rows && b.r1 * CELL < Math.min(ceiling - 0.15, 2.3);
  const top = cutOff && b.r0 * CELL <= 0.2 ? DOOR_TOP : b.r1 * CELL;
  const width = to - from;
  const height = top - bottom;

  let kind: OpeningKind;
  if (bottom <= 0.2 && top > 1.7 && width >= 0.5) {
    const reachesCeiling = top > ceiling - 0.15;
    kind = reachesCeiling || (width > 1.3 && wall.measured) ? 'opening' : 'door';
  } else if (bottom > 0.2 && bottom < 1.7 && width >= 0.35 && height >= 0.35 && top > 1.4 && top < ceiling - 0.05) kind = 'window';
  else return null;

  // A real opening is framed by scanned wall; a spot nobody looked at usually is not.
  const frame = [
    fraction(b.r0, b.r1, (r) => b.c0 > 0 && at(r, b.c0 - 1) === Cell.Wall),
    fraction(b.r0, b.r1, (r) => b.c1 < grid.columns && at(r, b.c1) === Cell.Wall),
    ...(cutOff ? [] : [fraction(b.c0, b.c1, (c) => b.r1 < grid.rows && at(b.r1, c) === Cell.Wall)]),
    ...(kind === 'window' ? [fraction(b.c0, b.c1, (c) => b.r0 > 0 && at(b.r0 - 1, c) === Cell.Wall)] : []),
  ];
  const framed = frame.reduce((s, f) => s + f, 0) / frame.length;
  const empty = fraction(b.r0 * grid.columns, b.r1 * grid.columns, (i) => {
    const c = i % grid.columns;
    return c >= b.c0 && c < b.c1 && grid.cell[i] === Cell.Hole;
  }) * (grid.columns / (b.c1 - b.c0));
  const through = sightLines ? countThrough(sightLines, wall, from, to, bottom, top) : 0;
  // Something always shows through an open door. Windows look out on the sky, which gives no reading.
  let confidence = 0.15 + 0.5 * framed + 0.3 * empty + 0.05 * Math.min(1, through / 8);
  // a patch the camera missed has ragged edges and nothing behind them
  const crisp = framed > 0.97 && empty > 0.97;
  if (kind === 'window' && !crisp && through < 3 && !hasReveal(samples, wall, { from, to, bottom, top })) confidence *= 0.5;
  if (sightLines && kind !== 'window' && through < 3) confidence *= 0.5;
  // a gap up to the ceiling that nobody looked through is a stretch of wall nobody looked at
  if (framed < 0.45 || (kind !== 'window' && confidence < 0.4)) return null;
  return { wall, kind, from, to, bottom: kind === 'window' ? bottom : 0, top, confidence };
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
