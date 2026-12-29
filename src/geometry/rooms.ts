import type { Vec2, Wall } from '../types/model';
import { closestPointOnSegment, dist2 } from './vec';
import { endpointKey } from './walls';

export interface DetectedRoom {
  boundary: Vec2[]; // CCW polygon
  areaSqm: number;
  centroid: Vec2;
}

const EPS = 1e-7;
const ON_SEG_TOL2 = 1e-3 * 1e-3; // ~1mm: node considered "on" a wall's interior

function shoelace(poly: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function polygonCentroid(poly: Vec2[]): Vec2 {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

/**
 * Detect enclosed rooms from wall centerlines via minimal-cycle (planar face) traversal.
 * Welds coincident endpoints, splits walls at T-junctions, then walks faces. Returns the
 * bounded faces (rooms) as CCW polygons with shoelace areas; the unbounded face is dropped.
 */
export function detectRooms(walls: Wall[]): DetectedRoom[] {
  if (walls.length < 3) return [];

  // 1. nodes (welded by quantized key)
  const nodeIndex = new Map<string, number>();
  const nodes: Vec2[] = [];
  const nodeOf = (p: Vec2): number => {
    const k = endpointKey(p);
    let i = nodeIndex.get(k);
    if (i === undefined) {
      i = nodes.length;
      nodes.push({ x: p.x, y: p.y });
      nodeIndex.set(k, i);
    }
    return i;
  };
  for (const w of walls) {
    nodeOf(w.start);
    nodeOf(w.end);
  }

  // 2. split walls at interior nodes (T-junctions) -> unique segments
  const segSet = new Set<string>();
  const segments: Array<[number, number]> = [];
  const addSeg = (a: number, b: number) => {
    if (a === b) return;
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (segSet.has(k)) return;
    segSet.add(k);
    segments.push([a, b]);
  };
  for (const w of walls) {
    const onPts: Array<{ t: number; idx: number }> = [];
    for (let i = 0; i < nodes.length; i++) {
      const { point, t } = closestPointOnSegment(nodes[i], w.start, w.end);
      if (t > EPS && t < 1 - EPS && dist2(point, nodes[i]) < ON_SEG_TOL2) {
        onPts.push({ t, idx: i });
      }
    }
    onPts.sort((p, q) => p.t - q.t);
    const seq = [nodeOf(w.start), ...onPts.map((o) => o.idx), nodeOf(w.end)];
    for (let i = 0; i < seq.length - 1; i++) addSeg(seq[i], seq[i + 1]);
  }

  // 3. half-edges + per-node adjacency sorted by angle
  interface HE {
    from: number;
    to: number;
    angle: number;
  }
  const he: HE[] = [];
  for (const [a, b] of segments) {
    he.push({ from: a, to: b, angle: Math.atan2(nodes[b].y - nodes[a].y, nodes[b].x - nodes[a].x) });
    he.push({ from: b, to: a, angle: Math.atan2(nodes[a].y - nodes[b].y, nodes[a].x - nodes[b].x) });
  }
  const twin = (id: number) => id ^ 1; // pairs (2s, 2s+1)

  const outgoing: number[][] = nodes.map(() => []);
  for (let id = 0; id < he.length; id++) outgoing[he[id].from].push(id);
  for (const list of outgoing) list.sort((i, j) => he[i].angle - he[j].angle);
  const posInOut: Map<number, number>[] = outgoing.map((list) => {
    const m = new Map<number, number>();
    list.forEach((id, i) => m.set(id, i));
    return m;
  });

  // next half-edge in a face: clockwise step around the shared vertex
  const nextInFace = (id: number): number => {
    const v = he[id].to;
    const t = twin(id);
    const list = outgoing[v];
    const pos = posInOut[v].get(t)!;
    return list[(pos - 1 + list.length) % list.length];
  };

  // 4. traverse faces
  const visited = new Array<boolean>(he.length).fill(false);
  const rooms: DetectedRoom[] = [];
  for (let start = 0; start < he.length; start++) {
    if (visited[start]) continue;
    const cycle: number[] = [];
    let cur = start;
    let guard = 0;
    while (!visited[cur] && guard++ < he.length + 1) {
      visited[cur] = true;
      cycle.push(cur);
      cur = nextInFace(cur);
    }
    if (cur !== start || cycle.length < 3) continue;
    const poly = cycle.map((id) => nodes[he[id].from]);
    const signed = shoelace(poly);
    // Bounded interior faces come out CCW (positive) with this next() rule; the single
    // unbounded face is CW (negative) — skip it and any degenerate (dangling) faces.
    if (signed <= EPS) continue;
    rooms.push({ boundary: poly, areaSqm: signed, centroid: polygonCentroid(poly) });
  }
  return rooms;
}
