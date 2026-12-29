import type { Vec2 } from '../../types/model';
import { dist, lerp } from '../../geometry/vec';

/** Post and panel positions of a fence run. */

export interface FencePanel {
  from: Vec2;
  to: Vec2;
  length: number;
  angle: number;
}

export interface FenceLayout {
  posts: { at: Vec2; angle: number }[];
  panels: FencePanel[];
}

/** Posts at every corner and at most `spacing` apart, with a panel between neighbours. */
export function fenceLayout(points: Vec2[], spacing = 1.8): FenceLayout {
  const posts: FenceLayout['posts'] = [];
  const panels: FencePanel[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const l = dist(a, b);
    if (l < 0.05) continue;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const n = Math.max(1, Math.ceil(l / spacing - 1e-6));
    for (let k = 0; k < n; k++) {
      const from = lerp(a, b, k / n);
      const to = lerp(a, b, (k + 1) / n);
      const last = posts.at(-1);
      if (!last || dist(last.at, from) > 1e-3) posts.push({ at: from, angle });
      panels.push({ from, to, length: l / n, angle });
    }
    if (dist(b, posts[0].at) > 1e-3) posts.push({ at: b, angle });
  }
  return { posts, panels };
}
