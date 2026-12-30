import type { Id, Vec2 } from '../../types/model';
import { item, type Storey } from '../layout';

/** Steel mesh fences and spectator rails along a line, one catalog item per straight stretch. */
export function enclose(storey: Storey, points: Vec2[], kind: 'mesh' | 'rail', height: number, color?: Id): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 0.5) continue;
    storey.items.push({
      id: kind === 'mesh' ? 'site.meshfence' : 'site.rail', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: 0, turn: Math.atan2(b.y - a.y, b.x - a.x),
      params: { width: +l.toFixed(2), height }, materials: color ? { body: color } : undefined,
    });
  }
}
