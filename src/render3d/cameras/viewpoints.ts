/** Where cameras start: the overall view for orbiting, and a good spot to stand in for walking. Pure maths. */
import { polygonCentroid } from '../../geometry/rooms';
import { getCatalogItem } from '../../catalog/registry';
import { itemDims } from '../../catalog/dims';
import { pointInPolygon } from '../../geometry/roomFaces';
import { extentSize, projectExtent, type Extent } from '../../structures/extent';
import { boundsOf } from '../../site/geometry/polygon';
import type { Floor, Site, Vec2 } from '../../types/model';

export const EYE_HEIGHT = 1.6;

export interface PlanBounds {
  cx: number;
  cz: number;
  size: number;
}

function extent(points: Vec2[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/** Overall bounds. Sports grounds and frames count as well; a garden round a house does not. */
export function planBounds(floors: Floor[], site?: Site): PlanBounds {
  if (floors.some((f) => f.structure?.length) || site?.markings?.length || !floors.some((f) => f.walls.length)) {
    const e = projectExtent(floors, site);
    if (e) return { cx: (e.minX + e.maxX) / 2, cz: (e.minY + e.maxY) / 2, size: Math.max(extentSize(e), 4) };
  }
  const points = floors.flatMap((f) => f.walls.flatMap((w) => [w.start, w.end]));
  if (!points.length) return { cx: 0, cz: 0, size: 6 };
  const e = extent(points);
  return { cx: (e.minX + e.maxX) / 2, cz: (e.minY + e.maxY) / 2, size: Math.max(e.maxX - e.minX, e.maxY - e.minY, 4) };
}

/** What there is to see outdoors: a pitch larger than the building beside it, or whatever there is when nothing is built. */
function openGround(floor: Floor, site?: Site): Extent | undefined {
  const size = (e: Extent) => (e.maxX - e.minX) * (e.maxY - e.minY);
  const of = (kind: 'pitch' | 'court') => site?.zones.filter((z) => z.kind === kind && z.boundary.length > 2).map((z) => boundsOf(z.boundary)).sort((a, b) => size(b) - size(a))[0];
  const pitch = of('pitch') ?? of('court');
  if (!floor.walls.length) return pitch ?? projectExtent([floor], site);
  return pitch && size(pitch) > floor.rooms.reduce((n, r) => n + r.areaSqm, 0) * 1.5 ? pitch : undefined;
}

const LARGE_ROOM = 150; // m²

/** In a hall: beside the middle, wherever racks and machines leave the longest view. */
function clearLane(floor: Floor, outline: Vec2[], from: (side: number) => Vec2, look: [number, number], width: number): Vec2 {
  const boxes = floor.items.flatMap((i) => {
    const def = i.source.kind === 'catalog' ? getCatalogItem(i.source.catalogItemId) : undefined;
    if (!def || def.mount === 'ceiling' || def.id === 'sport.net') return []; // one looks over a net
    const { w, d } = itemDims(def, i);
    const r = i.transform.rotationY;
    return [{ x: i.transform.position.x, y: i.transform.position.z, c: Math.cos(r), s: Math.sin(r), w: w / 2 + 0.8, d: d / 2 + 0.8 }];
  });
  const blocked = (p: Vec2) => boxes.some((b) => Math.abs((p.x - b.x) * b.c + (p.y - b.y) * b.s) < b.w && Math.abs((p.y - b.y) * b.c - (p.x - b.x) * b.s) < b.d);
  let best = from(0);
  let score = -1;
  for (let k = 0; k <= 16; k++) {
    const side = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (width / 18);
    const p = from(side);
    let free = 0;
    for (let q = p; free < 40 && pointInPolygon(q, outline) && !blocked(q); free += 0.8) q = { x: p.x + look[0] * free, y: p.y + look[1] * free };
    if (free - Math.abs(side) * 0.05 > score) [best, score] = [p, free - Math.abs(side) * 0.05];
  }
  return best;
}

/** Stand near the back of the largest room and look along its longer side, not into a wall. */
export function walkStart(floor: Floor | undefined, site?: Site): { start: [number, number]; look: [number, number] } {
  const room = floor?.rooms.length ? floor.rooms.reduce((a, b) => (b.areaSqm > a.areaSqm ? b : a)) : null;
  const ground = floor && openGround(floor, site);
  // from the near side, looking across it
  if (ground) return { start: [(ground.minX + ground.maxX) / 2, (ground.minY + ground.maxY) / 2 + (ground.maxY - ground.minY) * 0.38], look: [0, -1] };
  const points = room?.boundary ?? floor?.walls.flatMap((w) => [w.start, w.end]) ?? [];
  if (!points.length) return { start: [0, 0], look: [1, 0] };
  const e = extent(points);
  const c = room ? polygonCentroid(room.boundary) : { x: (e.minX + e.maxX) / 2, y: (e.minY + e.maxY) / 2 };
  const wide = e.maxX - e.minX >= e.maxY - e.minY;
  const look: [number, number] = wide ? [1, 0] : [0, 1];
  const back = Math.max(0, (wide ? e.maxX - e.minX : e.maxY - e.minY) / 2 - 0.7);
  const from = (side: number): Vec2 => ({ x: c.x - look[0] * back + look[1] * side, y: c.y - look[1] * back + look[0] * side });
  const start = room && floor && room.areaSqm > LARGE_ROOM ? clearLane(floor, room.boundary, from, look, wide ? e.maxY - e.minY : e.maxX - e.minX) : from(0);
  return { start: [start.x, start.y], look };
}
