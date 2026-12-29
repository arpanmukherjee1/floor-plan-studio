import type { MeshGroup, ScanMesh } from '../types';
import { GRID_H, GRID_W } from './depthFusion';
import { isStretched } from './meshOps';
import type { PhotoSet, Shot } from './photoSet';

/**
 * Puts the photos onto the mesh: evens out exposure between photos, picks the best photo per triangle
 * (preferring what its neighbours use, so there are few seams) and fills uncovered spots with nearby colour.
 */

export type Progress = (label: string, fraction?: number) => Promise<void>;

const CANDIDATES = 4; // photos remembered per triangle
const NO_PHOTO = -1;
const DROP = -2;

interface Hit {
  shot: number;
  u: number;
  v: number;
}

class Projector {
  private readonly lists = new Map<number, number[]>();
  private readonly thumbs: Uint8Array[];
  /** Browsers disagree on whether camera images arrive upside down; settled in matchExposure(). */
  flipped = false;

  constructor(readonly set: PhotoSet) {
    this.thumbs = set.readThumbs();
  }

  /** Nothing but black: the browser refused to hand over the images. */
  get blank(): boolean {
    return !this.thumbs.some((px) => {
      for (let q = 0; q < px.length; q += 404) if (px[q] + px[q + 1] + px[q + 2] > 30) return true;
      return false;
    });
  }

  /** Where a point lands in a photo (0..1), or null when outside or hidden. */
  see(shot: number, x: number, y: number, z: number): Hit | null {
    const s = this.set.shots[shot];
    const m = s.viewProjection;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w < 0.15) return null;
    const u = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5;
    const v = ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5 + 0.5;
    if (u < 0.01 || v < 0.01 || u > 0.99 || v > 0.99) return null;
    const depth = s.depth[Math.floor((1 - v) * GRID_H) * GRID_W + Math.floor(u * GRID_W)];
    if (!(depth > 0) || Math.abs(depth - w) > 0.1 + 0.07 * w) return null;
    return { shot, u, v };
  }

  /** Photos that may show a point, nearest first; shared by each half-metre of space. */
  near(x: number, y: number, z: number): number[] {
    const [a, b, c] = [x, y, z].map((v) => Math.floor(v * 2));
    const key = ((a + 1024) * 2048 + b + 1024) * 2048 + c + 1024;
    const known = this.lists.get(key);
    if (known) return known;
    const X = a / 2 + 0.25, Y = b / 2 + 0.25, Z = c / 2 + 0.25;
    const found: [number, number][] = [];
    this.set.shots.forEach(({ viewProjection: m }, i) => {
      const w = m[3] * X + m[7] * Y + m[11] * Z + m[15];
      if (w < -0.4) return;
      const r = Math.max(w, 0.3);
      const pad = 1 + 1.6 / r;
      if (Math.abs(m[0] * X + m[4] * Y + m[8] * Z + m[12]) < r * pad && Math.abs(m[1] * X + m[5] * Y + m[9] * Z + m[13]) < r * pad)
        found.push([w < 0.3 ? 3 : w, i]);
    });
    const list = found.sort((p, q) => p[0] - q[0]).slice(0, 16).map((p) => p[1]);
    this.lists.set(key, list);
    return list;
  }

  /** Pixel colour in the quarter-size copy. */
  colour({ shot, u, v }: Hit, flipped = this.flipped): [number, number, number] {
    const { photo, sheet, shots } = this.set;
    const s = shots[shot];
    const px = this.thumbs[s.page];
    const row = Math.floor((s.y + (flipped ? 1 - v : v) * photo.h) / 4);
    const q = (row * (sheet.w >> 2) + Math.floor((s.x + u * photo.w) / 4)) * 4;
    return [px[q], px[q + 1], px[q + 2]];
  }

  /** Position in the full sheet, 0..1. */
  sheetUv({ shot, u, v }: Hit): [number, number] {
    const { photo, sheet, shots } = this.set;
    const s: Shot = shots[shot];
    return [(s.x + u * photo.w) / sheet.w, (s.y + (this.flipped ? 1 - v : v) * photo.h) / sheet.h];
  }

  /** Gains that make overlapping photos agree on brightness, and whether images are upside down. */
  matchExposure(points: Float32Array, count: number): void {
    const views: Hit[][] = [];
    const step = Math.max(1, Math.floor(count / 9000));
    for (let i = 0; i < count; i += step) {
      const [x, y, z] = points.subarray(i * 3, i * 3 + 3);
      const hits = this.near(x, y, z).flatMap((k) => this.see(k, x, y, z) ?? []);
      if (hits.length > 1) views.push(hits);
    }
    if (views.length <= 50) return;
    const upright = this.solveGains(views, false);
    const upsideDown = this.solveGains(views, true);
    this.flipped = upsideDown.error < upright.error * 0.97;
    (this.flipped ? upsideDown : upright).gains.forEach((g, k) => (this.set.shots[k].gain = g));
  }

  private solveGains(views: Hit[][], flipped: boolean): { gains: Float32Array; error: number } {
    const gains = new Float32Array(this.set.shots.length).fill(1);
    const light = views.map((hits) =>
      hits.map((h) => {
        const [r, g, b] = this.colour(h, flipped);
        return { shot: h.shot, l: r * 0.3 + g * 0.6 + b * 0.1 + 1 };
      }),
    );
    let error = 0;
    for (let round = 0; round < 25; round++) {
      const a = new Float32Array(gains.length);
      const b = new Float32Array(gains.length);
      error = 0;
      for (const group of light) {
        const mean = group.reduce((s, { shot, l }) => s + gains[shot] * l, 0) / group.length;
        for (const { shot, l } of group) {
          a[shot] += mean * l;
          b[shot] += l * l;
          error += Math.abs(gains[shot] * l - mean);
        }
      }
      for (let k = 0; k < gains.length; k++) if (b[k]) gains[k] = a[k] / b[k];
      const mean = gains.reduce((s, g) => s + g, 0) / gains.length;
      for (let k = 0; k < gains.length; k++) gains[k] = Math.min(1.8, Math.max(0.55, gains[k] / mean));
    }
    return { gains, error };
  }
}

/** Mesh with photo coordinates and per-vertex colours. Without usable photos it comes back uncoloured. */
export async function textureMesh(
  geometry: { positions: Float32Array; normals: Float32Array; indices: Uint32Array },
  photos: PhotoSet | null,
  points: { data: Float32Array; count: number },
  voxel: number,
  progress: Progress,
): Promise<ScanMesh> {
  const { positions: P, normals: N, indices: I } = geometry;
  const projector = photos?.shots.length ? new Projector(photos) : null;
  const usable = projector && !projector.blank ? projector : null;
  if (usable) {
    await progress('Matching photos');
    usable.matchExposure(points.data, points.count);
  }
  const label = usable ? await pickPhotos(usable, P, N, I, progress) : new Int16Array(I.length / 3).fill(NO_PHOTO);
  for (let t = 0; t < label.length; t++) if (isStretched(P, I[t * 3], I[t * 3 + 1], I[t * 3 + 2], voxel * 4)) label[t] = DROP;
  const tint = usable ? vertexColours(usable, P, I, label) : null;

  // Grouped by photo sheet, uncovered triangles last. Vertices split where the photo changes.
  const source: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const groups: MeshGroup[] = [];
  const made = new Map<number, number>();
  const pageOf = (t: number) => (label[t] >= 0 ? photos!.shots[label[t]].page : label[t] === NO_PHOTO ? -1 : null);
  for (const page of [...Array.from({ length: usable ? photos!.pageCount : 0 }, (_, i) => i), -1]) {
    const start = indices.length;
    for (let t = 0; t < label.length; t++) {
      if (pageOf(t) !== page) continue;
      for (let e = 0; e < 3; e++) {
        const i = I[t * 3 + e];
        const key = (label[t] + 1) * (P.length / 3) + i;
        let o = made.get(key);
        if (o === undefined) {
          o = source.length;
          made.set(key, o);
          source.push(i);
          const hit = page >= 0 ? usable!.see(label[t], P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) : null;
          uvs.push(...(hit ? usable!.sheetUv(hit) : [0, 0]));
        }
        indices.push(o);
      }
    }
    if (indices.length > start) groups.push({ page, start, count: indices.length - start });
  }

  const pick = (from: Float32Array) => Float32Array.from({ length: source.length * 3 }, (_, k) => from[source[Math.floor(k / 3)] * 3 + (k % 3)]);
  const pages: Blob[] = [];
  if (usable)
    for (let page = 0; page < photos!.pageCount; page++) {
      await progress('Saving photos', page / photos!.pageCount);
      pages.push(await photos!.encodePage(page));
    }
  return {
    positions: pick(P),
    normals: pick(N),
    indices: Uint32Array.from(indices),
    uvs: usable ? Float32Array.from(uvs) : undefined,
    colors: tint ? Uint8Array.from(pick(tint), Math.round) : undefined,
    groups,
    pages,
  };
}

async function pickPhotos(projector: Projector, P: Float32Array, N: Float32Array, I: Uint32Array, progress: Progress): Promise<Int16Array> {
  const count = I.length / 3;
  const candidate = new Int16Array(count * CANDIDATES).fill(NO_PHOTO);
  const score = new Float32Array(count * CANDIDATES);
  const label = new Int16Array(count).fill(NO_PHOTO);
  const seeVertex = (k: number, i: number) => projector.see(k, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  for (let t = 0; t < count; t++) {
    if (t % 25_000 === 0) await progress('Placing photos', t / count);
    const [ia, ib, ic] = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
    const a = ia * 3;
    for (const k of projector.near(P[a], P[a + 1], P[a + 2])) {
      const M = projector.set.shots[k].pose;
      const dx = M[12] - P[a], dy = M[13] - P[a + 1], dz = M[14] - P[a + 2];
      const distance = Math.hypot(dx, dy, dz);
      const facing = (dx * N[a] + dy * N[a + 1] + dz * N[a + 2]) / distance;
      if (facing < 0.15 || !seeVertex(k, ib) || !seeVertex(k, ic)) continue;
      const hit = seeVertex(k, ia);
      if (!hit) continue;
      const offCentre = (hit.u - 0.5) ** 2 + (hit.v - 0.5) ** 2;
      insertCandidate(candidate, score, t * CANDIDATES, k, (facing / Math.max(distance, 0.7)) * (1 - 1.2 * offCentre));
    }
    label[t] = candidate[t * CANDIDATES];
  }

  const neighbour = triangleNeighbours(I, P.length / 3);
  for (let pass = 0; pass < 14; pass++)
    for (let t = 0; t < count; t++) {
      let best = 0;
      for (let e = 0; e < CANDIDATES; e++) {
        const k = candidate[t * CANDIDATES + e];
        if (k < 0) break;
        let same = 0;
        for (let r = 0; r < 3; r++) if (neighbour[t * 3 + r] >= 0 && label[neighbour[t * 3 + r]] === k) same++;
        const q = score[t * CANDIDATES + e] * (1 + 0.9 * same);
        if (q > best) {
          best = q;
          label[t] = k;
        }
      }
    }
  return label;
}

/** Keep a triangle's candidate list sorted, best first. */
function insertCandidate(candidate: Int16Array, score: Float32Array, at: number, shot: number, q: number): void {
  for (let e = 0; e < CANDIDATES; e++) {
    if (q <= score[at + e]) continue;
    for (let r = CANDIDATES - 1; r > e; r--) {
      score[at + r] = score[at + r - 1];
      candidate[at + r] = candidate[at + r - 1];
    }
    score[at + e] = q;
    candidate[at + e] = shot;
    return;
  }
}

function triangleNeighbours(I: Uint32Array, vertexCount: number): Int32Array {
  const neighbour = new Int32Array(I.length).fill(-1);
  const open = new Map<number, number>();
  for (let k = 0; k < I.length; k++) {
    const t = Math.floor(k / 3);
    const a = I[k];
    const b = I[t * 3 + ((k + 1) % 3)];
    const other = open.get(b * vertexCount + a);
    if (other === undefined) open.set(a * vertexCount + b, k);
    else {
      neighbour[k] = Math.floor(other / 3);
      neighbour[other] = t;
      open.delete(b * vertexCount + a);
    }
  }
  return neighbour;
}

/** sRGB 0..255 per vertex: sampled where a photo covers it, spread in from the surroundings elsewhere. */
function vertexColours(projector: Projector, P: Float32Array, I: Uint32Array, label: Int16Array): Float32Array {
  const n = P.length / 3;
  const colour = new Float32Array(n * 3);
  const known = new Uint8Array(n);
  const open: number[] = [];
  for (let t = 0; t < label.length; t++) {
    if (label[t] === NO_PHOTO) open.push(t);
    if (label[t] < 0) continue;
    for (let e = 0; e < 3; e++) {
      const i = I[t * 3 + e];
      const hit = known[i] ? null : projector.see(label[t], P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      if (!hit) continue;
      const gain = projector.set.shots[label[t]].gain;
      projector.colour(hit).forEach((v, c) => (colour[i * 3 + c] = Math.min(255, v * gain)));
      known[i] = 1;
    }
  }
  const fixed = known.slice();
  const sum = new Float32Array(n * 3);
  const count = new Uint16Array(n);
  for (let pass = 0; pass < 120; pass++) {
    sum.fill(0);
    count.fill(0);
    for (const t of open)
      for (let e = 0; e < 3; e++) {
        const a = I[t * 3 + e];
        if (fixed[a]) continue;
        for (let r = 1; r < 3; r++) {
          const b = I[t * 3 + ((e + r) % 3)];
          if (!known[b]) continue;
          for (let c = 0; c < 3; c++) sum[a * 3 + c] += colour[b * 3 + c];
          count[a]++;
        }
      }
    for (const t of open)
      for (let e = 0; e < 3; e++) {
        const a = I[t * 3 + e];
        if (!count[a]) continue;
        for (let c = 0; c < 3; c++) colour[a * 3 + c] = sum[a * 3 + c] / count[a];
        known[a] = 1;
      }
  }
  for (let i = 0; i < n; i++) if (!known[i]) colour.fill(128, i * 3, i * 3 + 3);
  return colour;
}
