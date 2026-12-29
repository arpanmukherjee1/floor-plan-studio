import { Ray, Vector3, type Camera } from 'three';
import { edgeKey } from '../../geometry/subdivide';
import type { EditCage } from '../geometry/cage';
import { allEdges, type CageMode } from '../geometry/cageOps';
import { triangulate } from '../geometry/triangulate';

/** Which cage element is under the pointer. Points and edges are picked in screen space, faces by ray. */

const REACH = 12; // px

export interface PickView {
  camera: Camera;
  width: number;
  height: number;
  /** Cage space -> world. */
  toWorld: (p: Vector3) => Vector3;
  /** Pointer ray in cage space. */
  ray: Ray;
  x: number; // px
  y: number;
}

export function pickCage(cage: EditCage, mode: CageMode, view: PickView): string | null {
  if (mode === 'face') return pickFace(cage, view.ray);
  const pts: { x: number; y: number; depth: number }[] = [];
  for (let i = 0; i < cage.positions.length; i += 3) {
    const v = view.toWorld(new Vector3(cage.positions[i], cage.positions[i + 1], cage.positions[i + 2])).project(view.camera);
    pts.push({ x: ((v.x + 1) / 2) * view.width, y: ((1 - v.y) / 2) * view.height, depth: v.z });
  }
  let best: string | null = null, bestScore = Infinity;
  const offer = (id: string, distance: number, depth: number) => {
    if (distance > REACH) return;
    const score = depth * 400 + distance; // the nearer element wins unless the other is much closer to the pointer
    if (score < bestScore) [best, bestScore] = [id, score];
  };
  if (mode === 'vertex') pts.forEach((p, i) => offer(String(i), Math.hypot(p.x - view.x, p.y - view.y), p.depth));
  else
    for (const key of allEdges(cage)) {
      const [a, b] = key.split('_').map((v) => pts[Number(v)]);
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((view.x - a.x) * dx + (view.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      offer(key, Math.hypot(a.x + dx * t - view.x, a.y + dy * t - view.y), a.depth + (b.depth - a.depth) * t);
    }
  return best;
}

function pickFace(cage: EditCage, ray: Ray): string | null {
  let best: string | null = null, near = Infinity;
  const hit = new Vector3();
  cage.faces.forEach((f, i) => {
    const p = triangulate({ positions: cage.positions, faces: [f], smoothAngle: 0 }, 0).positions;
    for (let t = 0; t < p.length; t += 9) {
      const [a, b, c] = [0, 3, 6].map((o) => new Vector3(p[t + o], p[t + o + 1], p[t + o + 2]));
      if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
      const d = hit.distanceTo(ray.origin);
      if (d < near) [best, near] = [String(i), d];
    }
  });
  return best;
}

/** Edges that continue straight through quads' corners from `edge`: a full edge loop. */
export function edgeLoop(cage: EditCage, edge: string): string[] {
  const byVertex = new Map<number, string[]>();
  for (const k of allEdges(cage)) for (const v of k.split('_').map(Number)) byVertex.set(v, [...(byVertex.get(v) ?? []), k]);
  const facesOf = new Map<string, number[]>();
  cage.faces.forEach((f, fi) => f.forEach((v, i) => {
    const k = edgeKey(v, f[(i + 1) % f.length]);
    facesOf.set(k, [...(facesOf.get(k) ?? []), fi]);
  }));
  const loop = new Set([edge]);
  for (const start of edge.split('_').map(Number)) {
    let v = start, k = edge;
    for (;;) {
      const mine = facesOf.get(k) ?? [];
      const around = byVertex.get(v)!;
      const next = around.length === 4 ? around.find((e) => e !== k && !(facesOf.get(e) ?? []).some((f) => mine.includes(f))) : undefined;
      if (!next || loop.has(next)) break;
      loop.add(next);
      v = next.split('_').map(Number).find((x) => x !== v)!;
      k = next;
    }
  }
  return [...loop];
}
