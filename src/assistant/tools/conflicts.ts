import { itemHeightClass } from './heightClass';
import { openingCenter, wallNormal } from '../../geometry/openings';
import type { Floor, PlacedItem, Vec2 } from '../../types/model';
import { footprint, mountOf, short, sourceRef } from './lookup';

/** What a person would see at once and Claude can't: furniture standing in furniture, in a wall or before a door. */

const corners = (item: PlacedItem, shrink = 0.03): Vec2[] => {
  const { w, d } = footprint(item);
  const { position: p, rotationY } = item.transform;
  const [c, s] = [Math.cos(rotationY), Math.sin(rotationY)];
  const [hw, hd] = [Math.max(0.01, w / 2 - shrink), Math.max(0.01, d / 2 - shrink)];
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => ({ x: p.x + c * x - s * y, y: p.z + s * x + c * y }));
};

/** Do two convex shapes overlap? Separating axes. */
function overlap(a: Vec2[], b: Vec2[]): boolean {
  for (const shape of [a, b])
    for (let i = 0; i < shape.length; i++) {
      const [p, q] = [shape[i], shape[(i + 1) % shape.length]];
      const [nx, ny] = [q.y - p.y, p.x - q.x];
      const range = (s: Vec2[]) => {
        const v = s.map((c) => c.x * nx + c.y * ny);
        return [Math.min(...v), Math.max(...v)];
      };
      const [[a0, a1], [b0, b1]] = [range(a), range(b)];
      if (a1 <= b0 || b1 <= a0) return false;
    }
  return true;
}

const solid = (item: PlacedItem) => mountOf(item) === 'floor' && itemHeightClass(sourceRef(item)) === 'solid';
/** Chairs belong under tables and desks. */
const pair = (a: string, b: string) => /chair|stool|bench/.test(a) && /table|desk|island|counter|parasol/.test(b);

export function conflicts(floor: Floor, ids: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const items = floor.items.filter(solid).map((item) => ({ item, shape: corners(item), name: sourceRef(item) }));
  const say = (i: { item: PlacedItem; name: string }) => `${i.name} (${short(i.item.id)})`;
  items.forEach((a, n) => {
    if (!ids.has(a.item.id)) return;
    items.forEach((b, m) => {
      if (m === n || (ids.has(b.item.id) && m < n) || pair(a.name, b.name) || pair(b.name, a.name)) return;
      if (overlap(a.shape, b.shape)) out.push(`${say(a)} stands in ${say(b)}`);
    });
    for (const wall of floor.walls) {
      const n1 = wallNormal(wall);
      const t = wall.thickness / 2 - 0.01;
      const body = [wall.start, wall.end, wall.end, wall.start].map((p, i) => ({ x: p.x + n1.x * (i < 2 ? t : -t), y: p.y + n1.y * (i < 2 ? t : -t) }));
      if (overlap(a.shape, body)) out.push(`${say(a)} sticks into wall ${short(wall.id)}`);
    }
    for (const o of floor.openings) {
      const wall = o.kind !== 'window' && floor.walls.find((w) => w.id === o.hostWallId);
      if (!wall) continue;
      const [c, v] = [openingCenter(wall, o.offset), wallNormal(wall)];
      const [r, side] = [0.55, { x: v.y * o.width * 0.4, y: -v.x * o.width * 0.4 }];
      const way = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([f, g]) => ({ x: c.x + v.x * r * f + side.x * g, y: c.y + v.y * r * f + side.y * g }));
      if (overlap(a.shape, way)) out.push(`${say(a)} blocks the ${o.kind} ${short(o.id)}`);
    }
  });
  return out.slice(0, 20);
}
