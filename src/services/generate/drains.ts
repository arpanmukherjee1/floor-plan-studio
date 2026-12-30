import { dist } from '../../geometry/vec';
import { pointInPolygon } from '../../geometry/roomFaces';
import { edgeDistance, offsetPolygon, orient } from '../../site/geometry/polygon';
import type { Vec2 } from '../../types/model';

/** Buried drains run straight from chamber to chamber, around the building and never under it. */

function crosses(a: Vec2, b: Vec2, outlines: Vec2[][]): boolean {
  const n = Math.max(2, Math.ceil(dist(a, b) / 0.3));
  for (let i = 1; i < n; i++) {
    const p = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n };
    if (outlines.some((o) => pointInPolygon(p, o))) return true;
  }
  return false;
}

/** For every node the next one downstream, towards `root` (index 0). Shortest way with few chambers. */
export function drainTree(nodes: Vec2[], outlines: Vec2[][], spacing: number): number[] {
  const next = nodes.map(() => -1);
  const cost = nodes.map((_, i) => (i ? Infinity : 0));
  const open = new Set(nodes.keys());
  // keep off the building, and off chambers of the other drain nearer to it, by most of the distance the closest one has
  const gap = Math.min(1.8, ...nodes.flatMap((n) => outlines.map((o) => (pointInPolygon(n, o) ? 0 : edgeDistance(n, o)))));
  const cut = outlines.map((o) => offsetPolygon(orient(o), gap * 0.85 - 0.05));
  while (open.size) {
    let at = -1;
    for (const i of open) if (at < 0 || cost[i] < cost[at] - 1e-9) at = i;
    open.delete(at);
    for (const j of open) {
      const d = dist(nodes[at], nodes[j]);
      const c = cost[at] + d + 1.5 + (d > spacing ? 30 : 0) + (cost[at] + d < cost[j] && crosses(nodes[at], nodes[j], cut) ? 200 : 0);
      if (c < cost[j] - 1e-9) [cost[j], next[j]] = [c, at];
    }
  }
  return next;
}

/** Corners of a ring round the building, plus points between them where a side is long. */
export function ringCorners(outline: Vec2[], offset: number, spacing: number): Vec2[] {
  const ring = offsetPolygon(orient(outline), offset);
  return ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.ceil(dist(a, b) / spacing));
    return Array.from({ length: n }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }));
  });
}

/** Which corners are needed to bring every source to the root. Sources come first after the root. */
export function usedNodes(next: number[], sources: number): Set<number> {
  const used = new Set([0]);
  for (let i = 1; i <= sources; i++) for (let at = i; at > 0 && !used.has(at); at = next[at]) used.add(at);
  return used;
}
