import { grown } from './blockGrid';
import type { DepthFusion } from './depthFusion';

/**
 * Reads the fused surface out of the distance grid: closes pinholes, smooths the field, then "surface nets"
 * (one vertex per grid cell the surface crosses, joined into quads). Small floating pieces are dropped.
 */

export interface TriangleSoup {
  positions: Float32Array;
  indices: Uint32Array;
}

const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;
/** Corner pairs of the 12 cube edges; corner bits are x=1, y=2, z=4. */
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
const MIN_WEIGHT = 0.2;
const MIN_PIECE_AREA = 0.12; // m²

export function extractSurface(fusion: DepthFusion): TriangleSoup {
  const cells = collectCells(fusion);
  const links = linkNeighbours(fusion, cells);
  const field = smoothField(cells.value.subarray(0, cells.n), links, 3);
  return dropSmallPieces(buildQuads(cells, links, field, fusion.settings.voxel), fusion.settings.voxel);
}

interface Cells {
  n: number;
  /** grid cell -> compact index, -1 when unused */
  id: Int32Array;
  /** x, y, z of every cell. */
  at: Int16Array;
  value: Float32Array;
}

function collectCells({ surface, weight, distanceSum }: DepthFusion): Cells {
  const c: Cells = { n: 0, id: new Int32Array(surface.cellCount + 4096 * 512).fill(-1), at: new Int16Array(0), value: new Float32Array(0) };
  const add = (cell: number, x: number, y: number, z: number, value: number) => {
    if (cell >= c.id.length) {
      const old = c.id;
      c.id = new Int32Array(Math.floor(Math.max(old.length * 1.5, cell + 1))).fill(-1);
      c.id.set(old);
    }
    const j = c.n++;
    c.id[cell] = j;
    c.at = grown(c.at, c.n * 3);
    c.value = grown(c.value, c.n);
    c.at[j * 3] = x;
    c.at[j * 3 + 1] = y;
    c.at[j * 3 + 2] = z;
    c.value[j] = value;
  };
  for (let b = 0, blocks = surface.blockCount; b < blocks; b++) {
    const [ox, oy, oz] = surface.origin(b);
    for (let q = 0; q < 512; q++) {
      const cell = b * 512 + q;
      if (weight[cell] > MIN_WEIGHT) add(cell, ox + (q >> 6), oy + ((q >> 3) & 7), oz + (q & 7), distanceSum[cell] / weight[cell]);
    }
  }
  for (let pass = 0; pass < 2; pass++) closePinholes(surface, c, add);
  return c;
}

/** Give empty cells with at least three known neighbours their average. */
function closePinholes(grid: DepthFusion['surface'], c: Cells, add: (cell: number, x: number, y: number, z: number, v: number) => void) {
  const candidates = new Map<number, [sum: number, n: number, x: number, y: number, z: number]>();
  for (let j = 0; j < c.n; j++)
    for (const [ax, ay, az] of AXES)
      for (const s of [1, -1]) {
        const x = c.at[j * 3] + ax * s, y = c.at[j * 3 + 1] + ay * s, z = c.at[j * 3 + 2] + az * s;
        const cell = grid.cell(x, y, z, true);
        if (cell < 0 || (cell < c.id.length && c.id[cell] >= 0)) continue;
        const e = candidates.get(cell);
        if (e) {
          e[0] += c.value[j];
          e[1]++;
        } else candidates.set(cell, [c.value[j], 1, x, y, z]);
      }
  for (const [cell, [sum, n, x, y, z]] of candidates) if (n >= 3) add(cell, x, y, z, sum / n);
}

/** Next and previous cell along each axis. Index n means "nothing there". */
interface Links {
  next: Int32Array[];
  prev: Int32Array[];
}

function linkNeighbours({ surface }: DepthFusion, c: Cells): Links {
  const empty = () => AXES.map(() => new Int32Array(c.n + 1).fill(c.n));
  const next = empty();
  const prev = empty();
  for (let j = 0; j < c.n; j++)
    AXES.forEach(([ax, ay, az], a) => {
      const cell = surface.cell(c.at[j * 3] + ax, c.at[j * 3 + 1] + ay, c.at[j * 3 + 2] + az);
      const o = cell < 0 || cell >= c.id.length ? -1 : c.id[cell];
      if (o >= 0) {
        next[a][j] = o;
        prev[a][o] = j;
      }
    });
  return { next, prev };
}

/** Average with neighbours. The extra last entry is NaN and marks missing cells. */
function smoothField(value: Float32Array, { next, prev }: Links, passes: number): Float32Array {
  const n = value.length;
  let field = new Float32Array(n + 1);
  field.set(value);
  field[n] = NaN;
  for (let pass = 0; pass < passes; pass++) {
    const out = field.slice();
    for (let j = 0; j < n; j++) {
      let sum = 0;
      let m = 0;
      for (let a = 0; a < 3; a++)
        for (const o of [next[a][j], prev[a][j]])
          if (o < n) {
            sum += field[o];
            m++;
          }
      if (m) out[j] = (field[j] + sum / m) / 2;
    }
    field = out;
  }
  return field;
}

function buildQuads(c: Cells, { next, prev }: Links, field: Float32Array, voxel: number): { vertices: number[]; triangles: number[] } {
  const n = c.n;
  const maxJump = voxel * 5; // opposite sides of a thin wall are not one surface
  const corner = new Int32Array(8);
  const d = new Float32Array(8);
  const vertexOf = new Int32Array(n + 1).fill(-1);
  const vertices: number[] = [];
  const triangles: number[] = [];

  for (let j = 0; j < n; j++) {
    corner[0] = j;
    corner[1] = next[0][j];
    corner[2] = next[1][j];
    corner[3] = next[1][corner[1]];
    for (let i = 0; i < 4; i++) corner[i + 4] = next[2][corner[i]];
    let missing = false;
    let negative = 0;
    for (let i = 0; i < 8 && !missing; i++) {
      d[i] = field[corner[i]];
      if (Number.isNaN(d[i])) missing = true;
      else if (d[i] < 0) negative++;
    }
    if (missing || !negative || negative === 8) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (const [p, q] of EDGES) {
      if (d[p] < 0 === d[q] < 0 || Math.abs(d[p] - d[q]) > maxJump) continue;
      const t = d[p] / (d[p] - d[q]);
      x += (p & 1) + t * ((q & 1) - (p & 1));
      y += ((p >> 1) & 1) + t * (((q >> 1) & 1) - ((p >> 1) & 1));
      z += (p >> 2) + t * ((q >> 2) - (p >> 2));
      m++;
    }
    if (!m) continue;
    vertexOf[j] = vertices.length / 3;
    vertices.push((c.at[j * 3] + x / m) * voxel, (c.at[j * 3 + 1] + y / m) * voxel, (c.at[j * 3 + 2] + z / m) * voxel);
  }

  for (let j = 0; j < n; j++)
    for (let a = 0; a < 3; a++) {
      const p = field[j];
      const q = field[next[a][j]];
      if (Number.isNaN(q) || p < 0 === q < 0 || Math.abs(p - q) > maxJump) continue;
      const bu = prev[(a + 1) % 3];
      const bw = prev[(a + 2) % 3];
      const A = vertexOf[bu[bw[j]]], B = vertexOf[bw[j]], G = vertexOf[j], H = vertexOf[bu[j]];
      if (A < 0 || B < 0 || G < 0 || H < 0) continue;
      if (p < 0) triangles.push(A, B, G, A, G, H);
      else triangles.push(A, G, B, A, H, G);
    }
  return { vertices, triangles };
}

function dropSmallPieces({ vertices, triangles }: { vertices: number[]; triangles: number[] }, voxel: number): TriangleSoup {
  const count = vertices.length / 3;
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const root = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let i = 0; i < triangles.length; i += 3) {
    parent[root(triangles[i + 1])] = root(triangles[i]);
    parent[root(triangles[i + 2])] = root(triangles[i]);
  }
  const size = new Int32Array(count);
  for (let i = 0; i < triangles.length; i += 3) size[root(triangles[i])]++;

  const least = MIN_PIECE_AREA / (voxel * voxel);
  const renumber = new Int32Array(count).fill(-1);
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    if (size[root(triangles[i])] < least) continue;
    for (let e = 0; e < 3; e++) {
      const o = triangles[i + e];
      if (renumber[o] < 0) {
        renumber[o] = positions.length / 3;
        positions.push(vertices[o * 3], vertices[o * 3 + 1], vertices[o * 3 + 2]);
      }
      indices.push(renumber[o]);
    }
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
