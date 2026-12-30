import type { Floor, Room, Vec2, Wall } from '../types/model';
import { pointInPolygon } from './roomFaces';
import { dist, mid } from './vec';

/**
 * How high a room is. Normally the storey's height, but a hall built beside a house is as tall as its walls, and
 * offices inside a hall end at theirs.
 */

type Storey = Pick<Floor, 'height' | 'walls'>;

const SHARE = 0.4; // of a room's outline that must have walls this low before the ceiling comes down to them
const LOWEST = 2; // m: parapets and half-height partitions carry no ceiling
const BOX = 1; // m a room must be lower than its storey to count as a box inside it

const cache = new WeakMap<Wall[], Map<Vec2[], { storey: number; height: number }>>();

export function roomHeight(room: Pick<Room, 'boundary'>, { height: storey, walls }: Storey): number {
  let known = cache.get(walls);
  if (!known) cache.set(walls, (known = new Map()));
  const hit = known.get(room.boundary);
  if (hit?.storey === storey) return hit.height;
  const height = measure(room.boundary, storey, walls);
  known.set(room.boundary, { storey, height });
  return height;
}

function measure(outline: Vec2[], storey: number, walls: Wall[]): number {
  if (walls.every((w) => Math.abs(w.height - storey) < 0.05)) return storey;
  const sides = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length];
    return { length: dist(a, b), height: wallAlong(mid(a, b), walls)?.height ?? storey };
  });
  const total = sides.reduce((s, e) => s + e.length, 0);
  const tall = sides.filter((s) => s.height >= LOWEST).sort((a, b) => a.height - b.height);
  let sum = 0;
  for (const s of tall) {
    sum += s.length;
    if (sum < total * SHARE) continue;
    return s.height > storey + 0.05 || s.height < storey - BOX ? s.height : storey;
  }
  return storey;
}

function wallAlong(p: Vec2, walls: Wall[]): Wall | undefined {
  return walls.find((w) => {
    const l = dist(w.start, w.end);
    return l > 1e-3 && dist(w.start, p) + dist(p, w.end) - l < 0.002;
  });
}

/** Height of the ceiling over a spot of the plan. */
export function ceilingAt(floor: Pick<Floor, 'height'> & Partial<Pick<Floor, 'walls' | 'rooms'>>, p: Vec2): number {
  const { walls, rooms, height } = floor;
  if (!walls || !rooms || walls.every((w) => Math.abs(w.height - height) < 0.05)) return height;
  const room = rooms.find((r) => pointInPolygon(p, r.boundary));
  return room ? roomHeight(room, { height, walls }) : height;
}
