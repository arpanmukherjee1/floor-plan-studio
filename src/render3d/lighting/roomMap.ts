/**
 * Which room is every spot of the plan in? Rasterises the active floor so the shaders can keep
 * light inside its room, and places the light probes where they can see something.
 * Pure maths (no three.js). Room ids are 1-based; 0 is outdoors.
 */
import { openingCenter } from '../../geometry/openings';
import { roomHeight } from '../../geometry/roomHeight';
import { closestPointOnSegment } from '../../geometry/vec';
import { wallLength } from '../../geometry/walls';
import type { Floor, Vec2 } from '../../types/model';

const TEXEL = 0.05; // m
const MAX_TEXELS = 1024;
const MARGIN = 0.3; // m of outdoors around the rooms
const DOOR_REACH = 1.1; // m over which light from the next room fades in around a doorway
const PROBE_SPACING = 0.75;
const PROBE_CLEARANCE = 0.18; // probes stay this far from walls
const MAX_COLUMNS = 180;

export interface RoomMap {
  min: Vec2;
  size: Vec2;
  width: number;
  height: number;
  /** Two bytes per texel: room id, and how open the spot is to neighbouring rooms (0..255). */
  data: Uint8Array;
  rooms: RoomInfo[];
}
export interface RoomInfo {
  id: number;
  min: Vec2;
  max: Vec2;
  area: number;
  /** m, floor to ceiling. */
  height: number;
  /** A clear spot near the middle, used to look around the room. */
  center: Vec2;
}
export interface ProbeColumns {
  min: Vec2;
  size: Vec2;
  nx: number;
  nz: number;
  /** Per column, x first: position and the room it belongs to (0 = unused). */
  positions: Vec2[];
  rooms: Uint8Array;
}

function inside(p: Vec2, poly: Vec2[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

function boundsOf(points: Vec2[]): { min: Vec2; max: Vec2 } {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { min: { x: Math.min(...xs), y: Math.min(...ys) }, max: { x: Math.max(...xs), y: Math.max(...ys) } };
}

/** Distance to the nearest wall face (negative inside a wall). */
function clearance(p: Vec2, floor: Floor): number {
  let d = Infinity;
  for (const w of floor.walls) {
    const { point } = closestPointOnSegment(p, w.start, w.end);
    d = Math.min(d, Math.hypot(p.x - point.x, p.y - point.y) - w.thickness / 2);
  }
  return d;
}

export function roomAt(map: RoomMap, p: Vec2): number {
  const x = Math.floor(((p.x - map.min.x) / map.size.x) * map.width);
  const y = Math.floor(((p.y - map.min.y) / map.size.y) * map.height);
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return 0;
  return map.data[(y * map.width + x) * 2];
}

export function buildRoomMap(floor: Floor): RoomMap | null {
  const rooms = floor.rooms.filter((r) => r.boundary.length >= 3).slice(0, 254);
  if (!rooms.length) return null;
  const all = boundsOf(rooms.flatMap((r) => r.boundary));
  const min = { x: all.min.x - MARGIN, y: all.min.y - MARGIN };
  const size = { x: all.max.x - all.min.x + 2 * MARGIN, y: all.max.y - all.min.y + 2 * MARGIN };
  const texel = Math.max(TEXEL, size.x / MAX_TEXELS, size.y / MAX_TEXELS);
  const width = Math.ceil(size.x / texel);
  const height = Math.ceil(size.y / texel);
  const data = new Uint8Array(width * height * 2);
  const doors = floor.openings
    .filter((o) => o.kind !== 'window')
    .flatMap((o) => {
      const wall = floor.walls.find((w) => w.id === o.hostWallId);
      return wall && wallLength(wall) > 1e-3 ? [{ at: openingCenter(wall, o.offset), half: o.width / 2 }] : [];
    });
  const boxes = rooms.map((r) => boundsOf(r.boundary));
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const p = { x: min.x + ((i + 0.5) / width) * size.x, y: min.y + ((j + 0.5) / height) * size.y };
      const k = rooms.findIndex((r, n) => {
        const b = boxes[n];
        return p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y && inside(p, r.boundary);
      });
      if (k < 0) continue;
      let open = 0;
      for (const d of doors) {
        const t = 1 - (Math.hypot(p.x - d.at.x, p.y - d.at.y) - d.half * 0.5) / DOOR_REACH;
        open = Math.max(open, Math.min(1, t));
      }
      const o = (j * width + i) * 2;
      data[o] = k + 1;
      data[o + 1] = Math.round(255 * open * open * (3 - 2 * open));
    }
  const map: RoomMap = { min, size, width, height, data, rooms: [] };
  map.rooms = rooms.map((r, i) => ({ id: i + 1, ...boxes[i], area: r.areaSqm, height: roomHeight(r, floor), center: clearSpot(map, floor, i + 1, boxes[i]) }));
  return map;
}

/** The spot of a room furthest from walls, preferring the middle. */
function clearSpot(map: RoomMap, floor: Floor, id: number, box: { min: Vec2; max: Vec2 }): Vec2 {
  const mid = { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2 };
  let best = mid;
  let score = -Infinity;
  const n = 12;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const p = { x: box.min.x + ((box.max.x - box.min.x) * i) / n, y: box.min.y + ((box.max.y - box.min.y) * j) / n };
      if (roomAt(map, p) !== id) continue;
      const s = Math.min(clearance(p, floor), 1.5) - 0.3 * Math.hypot(p.x - mid.x, p.y - mid.y);
      if (s > score) [score, best] = [s, p];
    }
  return best;
}

/** A regular grid of probe columns; those in walls or just outside are nudged into the nearest room. */
export function placeProbes(map: RoomMap, floor: Floor): ProbeColumns {
  const min = { x: map.min.x + MARGIN, y: map.min.y + MARGIN };
  const size = { x: map.size.x - 2 * MARGIN, y: map.size.y - 2 * MARGIN };
  const spacing = Math.max(PROBE_SPACING, Math.sqrt((size.x * size.y) / MAX_COLUMNS));
  const nx = Math.max(2, Math.round(size.x / spacing));
  const nz = Math.max(2, Math.round(size.y / spacing));
  const positions: Vec2[] = [];
  const rooms = new Uint8Array(nx * nz);
  const step = Math.max(0.12, spacing / 8);
  const reach = Math.ceil((spacing * 1.1) / step);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const home = { x: min.x + ((i + 0.5) / nx) * size.x, y: min.y + ((j + 0.5) / nz) * size.y };
      let best = home;
      let bestD = Infinity;
      let id = 0;
      for (let b = -reach; b <= reach; b++)
        for (let a = -reach; a <= reach; a++) {
          const d = a * a + b * b;
          if (d >= bestD) continue;
          const p = { x: home.x + a * step, y: home.y + b * step };
          const r = roomAt(map, p);
          if (r && clearance(p, floor) >= PROBE_CLEARANCE) [best, bestD, id] = [p, d, r];
        }
      positions.push(best);
      rooms[j * nx + i] = id;
    }
  return { min, size, nx, nz, positions, rooms };
}
