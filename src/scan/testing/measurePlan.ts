import { dist, lerp } from '../../geometry/vec';
import type { Vec2 } from '../../types/model';
import { draftRooms } from '../review/draftOps';
import type { PlanDraft } from '../types';
import { toScanSpace, type Walk } from './demoWalk';
import { scanToPlanPoint } from '../scanToPlan';
import { openingCentre, type TestFlat } from './testFlats';

/** How far a plan is from the flat it was scanned from. Lengths in cm. */
export interface PlanReport {
  rooms: number;
  /** Distance of the inside corners, after laying the plan over the truth as well as possible. */
  cornerMean: number;
  cornerMax: number;
  /** Largest error of a room's width or depth: what a tape measure would show. */
  sizeMax: number;
  height: number;
  openings: number;
  extraOpenings: string[];
  missedOpenings: string[];
  openingShiftMax: number;
  openingWidthMax: number;
  furniture: number;
  missedFurniture: string[];
  extraFurniture: string[];
  furnitureShiftMax: number;
  looseEnds: number;
}

const FACING = { '+z': 0, '-x': Math.PI / 2, '-z': Math.PI, '+x': -Math.PI / 2 };
const SYMMETRIC = /table|bathtub/;
/** Shapes that cannot be told apart by their box alone. */
const ALIKE: Record<string, string[]> = { nightstand: ['side.table'], desk: ['dining.table'] };

export function measurePlan(flat: TestFlat, walk: Walk, plan: PlanDraft): PlanReport {
  const place = (x: number, y: number): Vec2 => {
    const p = scanToPlanPoint(toScanSpace(x, 0, y, walk), plan.placement);
    return { x: p[0], y: p[2] };
  };
  const found = draftRooms(plan);
  const sameRoom = (truth: Vec2[]) => {
    const room = nearest(found, (f) => dist(middle(f.inner), middle(truth)));
    return room && dist(middle(room.inner), middle(truth)) < 0.5 ? room : undefined;
  };
  const pairs: [Vec2, Vec2][] = []; // truth, plan
  let fit = (p: Vec2) => p;
  for (let round = 0; round < 3; round++) {
    pairs.length = 0;
    for (const r of flat.rooms) {
      const truth = r.corners.map(([x, y]) => fit(place(x, y)));
      const room = sameRoom(truth);
      if (room) for (const c of truth) pairs.push([c, nearest(room.inner, (p) => dist(p, c))!]);
    }
    fit = after(fit, rigidFit(pairs));
  }
  const errors = pairs.map(([a, b]) => dist(a, b));
  const at = (x: number, y: number) => fit(place(x, y));

  let sizeMax = 0;
  let rooms = 0;
  for (const r of flat.rooms) {
    const truth = r.corners.map(([x, y]) => at(x, y));
    const room = sameRoom(truth);
    if (!room) continue;
    rooms++;
    const near = truth.map((c) => nearest(room.inner, (p) => dist(p, c))!);
    truth.forEach((c, i) => {
      const n = (i + 1) % truth.length;
      sizeMax = Math.max(sizeMax, Math.abs(dist(c, truth[n]) - dist(near[i], near[n])));
    });
  }

  const openings = plan.openings.filter((o) => o.include).map((o) => {
    const w = plan.walls.find((x) => x.id === o.wallId)!;
    return { ...o, at: lerp(w.start, w.end, o.offset / dist(w.start, w.end)) };
  });
  const missedOpenings: string[] = [];
  const matched = new Set<string>();
  let shift = 0;
  let width = 0;
  for (const w of flat.walls)
    for (const o of w.openings ?? []) {
      const c = openingCentre(w, o);
      const hit = openings.find((f) => !matched.has(f.id) && dist(f.at, at(c.x, c.y)) < 0.35 && (f.kind === o.kind || (o.kind === 'door' && f.kind === 'opening' && !o.leaf)));
      if (!hit) {
        missedOpenings.push(`${o.leaf ?? ''}${o.kind} at ${c.x.toFixed(1)},${c.y.toFixed(1)}`);
        continue;
      }
      matched.add(hit.id);
      shift = Math.max(shift, dist(hit.at, at(c.x, c.y)));
      width = Math.max(width, Math.abs(hit.width - (o.to - o.from)));
    }

  const items = plan.items.filter((i) => i.include);
  const used = new Set<string>();
  const missedFurniture: string[] = [];
  let moved = 0;
  for (const f of flat.furniture) {
    const c = at(f.x, f.z);
    const hit = nearest(items.filter((i) => !used.has(i.id)), (i) => dist(i.center, c));
    const near = hit && dist(hit.center, c) < 0.4;
    const same = near && (hit.catalogItemId === f.id || ALIKE[f.id]?.includes(hit.catalogItemId));
    const turned = near && !SYMMETRIC.test(f.id) && Math.cos(hit.rotation - FACING[f.facing]) < 0.95;
    if (near) used.add(hit.id);
    if (!same || turned) missedFurniture.push(`${f.id}: ${!near ? 'missing' : !same ? hit.catalogItemId : 'turned'}`);
    else moved = Math.max(moved, dist(hit.center, c));
  }

  const kept = plan.walls.filter((w) => w.include);
  const loose = kept.flatMap((w) => [w.start, w.end].filter((p) => !kept.some((o) => o !== w && onSegment(p, o.start, o.end))));
  const cm = (m: number) => Math.round(m * 1000) / 10;
  return {
    rooms,
    cornerMean: cm(errors.reduce((a, b) => a + b, 0) / Math.max(1, errors.length)),
    cornerMax: cm(Math.max(0, ...errors)),
    sizeMax: cm(sizeMax),
    height: cm(Math.abs(plan.height - flat.height)),
    openings: matched.size,
    missedOpenings,
    extraOpenings: openings.filter((o) => !matched.has(o.id)).map((o) => `${o.kind} ${o.width}x${o.height} at ${o.at.x.toFixed(1)},${o.at.y.toFixed(1)}`),
    openingShiftMax: cm(shift),
    openingWidthMax: cm(width),
    furniture: flat.furniture.length - missedFurniture.length,
    missedFurniture,
    extraFurniture: items.filter((i) => !used.has(i.id)).map((i) => i.catalogItemId),
    furnitureShiftMax: cm(moved),
    looseEnds: loose.length,
  };
}

function nearest<T>(list: T[], gap: (v: T) => number): T | undefined {
  return list.reduce<T | undefined>((best, v) => (best === undefined || gap(v) < gap(best) ? v : best), undefined);
}

/** Middle of the bounding box: unlike the corner average it does not care about extra corners. */
function middle(p: Vec2[]): Vec2 {
  const xs = p.map((v) => v.x);
  const ys = p.map((v) => v.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

const onSegment = (p: Vec2, a: Vec2, b: Vec2) => Math.abs(dist(p, a) + dist(p, b) - dist(a, b)) < 0.002;

/** Turn and shift that best lays the first points over the second ones. */
function rigidFit(pairs: [Vec2, Vec2][]): (p: Vec2) => Vec2 {
  const n = Math.max(1, pairs.length);
  const mean = (k: 0 | 1) => pairs.reduce((m, p) => ({ x: m.x + p[k].x / n, y: m.y + p[k].y / n }), { x: 0, y: 0 });
  const [a, b] = [mean(0), mean(1)];
  let sin = 0;
  let cos = 0;
  for (const [p, q] of pairs) {
    const [px, py, qx, qy] = [p.x - a.x, p.y - a.y, q.x - b.x, q.y - b.y];
    sin += px * qy - py * qx;
    cos += px * qx + py * qy;
  }
  const t = Math.atan2(sin, cos);
  const [c, s] = [Math.cos(t), Math.sin(t)];
  return ({ x, y }) => ({ x: b.x + c * (x - a.x) - s * (y - a.y), y: b.y + s * (x - a.x) + c * (y - a.y) });
}

const after = (f: (p: Vec2) => Vec2, g: (p: Vec2) => Vec2) => (p: Vec2) => g(f(p));
