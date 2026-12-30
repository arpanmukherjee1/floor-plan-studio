import { clampOffset, DEFAULT_DIMS } from '../../geometry/openings';
import { detectRooms } from '../../geometry/rooms';
import { closestPointOnSegment, cross, dist, dot, normalize, perp, round2, scale, sub, add } from '../../geometry/vec';
import { newId } from '../../lib/id';
import type { Vec2, Wall } from '../../types/model';
import type { DraftItem, DraftOpening, DraftWall, PlanDraft } from '../types';

/** Pure edits of a PlanDraft made on the review screen. Each returns a new draft. */

const TOUCH = 0.02; // m

const roundPoint = (p: Vec2): Vec2 => ({ x: round2(p.x), y: round2(p.y) });

/** Where the line through a wall crosses the line through p with direction d. */
function meet(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | null {
  const det = cross(d, e);
  if (Math.abs(det) < 0.2) return null;
  return add(p, scale(d, cross(sub(q, p), e) / det));
}

/** Slide a wall sideways. Walls that end on it stretch along, so corners stay closed. */
export function moveWall(draft: PlanDraft, id: string, distance: number): PlanDraft {
  const wall = draft.walls.find((w) => w.id === id);
  if (!wall) return draft;
  const dir = normalize(sub(wall.end, wall.start));
  const shift = scale(perp(dir), distance);
  const moved = { start: roundPoint(add(wall.start, shift)), end: roundPoint(add(wall.end, shift)) };
  const startMoves = new Map<string, number>(); // how far a neighbour's start moved along it
  const walls = draft.walls.map((w) => {
    if (w.id === id) return { ...w, ...moved };
    const next = { ...w };
    for (const end of ['start', 'end'] as const) {
      if (dist(closestPointOnSegment(w[end], wall.start, wall.end).point, w[end]) > TOUCH) continue;
      const p = meet(moved.start, dir, w.start, normalize(sub(w.end, w.start)));
      if (!p) continue;
      next[end] = roundPoint(p);
      if (end === 'start') startMoves.set(w.id, dot(sub(p, w.start), normalize(sub(w.end, w.start))));
    }
    return next;
  });
  // openings keep their place in the room when the wall's start moves
  const openings = draft.openings.map((o) => ({ ...o, offset: round2(o.offset - (startMoves.get(o.wallId) ?? 0)) }));
  return { ...draft, walls, openings };
}

export function patchWall(draft: PlanDraft, id: string, patch: Partial<DraftWall>): PlanDraft {
  return { ...draft, walls: draft.walls.map((w) => (w.id === id ? { ...w, ...patch } : w)) };
}

export function patchOpening(draft: PlanDraft, id: string, patch: Partial<DraftOpening>): PlanDraft {
  return { ...draft, openings: draft.openings.map((o) => (o.id === id ? keepInWall(draft, { ...o, ...patch }) : o)) };
}

export function patchItem(draft: PlanDraft, id: string, patch: Partial<DraftItem>): PlanDraft {
  return { ...draft, items: draft.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) };
}

function keepInWall(draft: PlanDraft, o: DraftOpening): DraftOpening {
  const wall = draft.walls.find((w) => w.id === o.wallId);
  if (!wall) return o;
  return { ...o, offset: round2(clampOffset(o.offset, o.width, dist(wall.start, wall.end))) };
}

/** Slide an opening towards a point, onto whichever wall is nearest. */
export function dragOpening(draft: PlanDraft, id: string, to: Vec2): PlanDraft {
  const near = draft.walls
    .filter((w) => w.include)
    .map((w) => ({ w, ...closestPointOnSegment(to, w.start, w.end) }))
    .sort((a, b) => dist(a.point, to) - dist(b.point, to))[0];
  if (!near) return draft;
  return patchOpening(draft, id, { wallId: near.w.id, offset: near.t * dist(near.w.start, near.w.end) });
}

export function addOpening(draft: PlanDraft, wallId: string, kind: 'door' | 'window'): { draft: PlanDraft; id: string } {
  const wall = draft.walls.find((w) => w.id === wallId)!;
  const opening: DraftOpening = { id: newId(), wallId, kind, offset: dist(wall.start, wall.end) / 2, ...DEFAULT_DIMS[kind], confidence: 1, include: true };
  return { draft: { ...draft, openings: [...draft.openings, keepInWall(draft, opening)] }, id: opening.id };
}

/** Take a wall (with its openings), an opening or a piece of furniture out. */
export function removeFromDraft(draft: PlanDraft, { type, id }: { type: 'wall' | 'opening' | 'item'; id: string }): PlanDraft {
  if (type === 'item') return { ...draft, items: draft.items.filter((i) => i.id !== id) };
  if (type === 'opening') return { ...draft, openings: draft.openings.filter((o) => o.id !== id) };
  return { ...draft, walls: draft.walls.filter((w) => w.id !== id), openings: draft.openings.filter((o) => o.wallId !== id) };
}

/** Pull a point onto a nearby wall end, else onto a wall, else level with `from`. */
export function snapToDraft(draft: PlanDraft, p: Vec2, reach: number, from?: Vec2, except?: string): Vec2 {
  const walls = draft.walls.filter((w) => w.include && w.id !== except);
  const ends = walls.flatMap((w) => [w.start, w.end]).filter((e) => dist(e, p) < reach && (!from || dist(e, from) > 0.05));
  if (ends.length) return ends.reduce((a, b) => (dist(b, p) < dist(a, p) ? b : a));
  let q = p;
  if (from) {
    // straight along or across, within 6 degrees
    if (Math.abs(p.y - from.y) < Math.abs(p.x - from.x) * 0.1) q = { x: p.x, y: from.y };
    else if (Math.abs(p.x - from.x) < Math.abs(p.y - from.y) * 0.1) q = { x: from.x, y: p.y };
  }
  for (const w of walls) {
    const near = closestPointOnSegment(q, w.start, w.end).point;
    if (dist(near, q) > reach) continue;
    // where the line being drawn meets the wall, so it stays straight
    const hit = from && dist(from, q) > 0.05 ? meet(from, normalize(sub(q, from)), w.start, normalize(sub(w.end, w.start))) : null;
    return roundPoint(hit && dist(hit, q) < reach * 1.5 ? hit : near);
  }
  return roundPoint(q);
}

export function addWall(draft: PlanDraft, start: Vec2, end: Vec2): { draft: PlanDraft; id: string } | null {
  if (dist(start, end) < 0.15) return null;
  const usual = draft.walls.map((w) => w.thickness).sort((a, b) => a - b)[draft.walls.length >> 1] ?? 0.12;
  const wall: DraftWall = { id: newId(), start: roundPoint(start), end: roundPoint(end), thickness: usual, measuredThickness: false, confidence: 1, include: true };
  return { draft: { ...draft, walls: [...draft.walls, wall] }, id: wall.id };
}

/** Move one end of a wall. Openings keep their distance from the other end. */
export function moveWallEnd(draft: PlanDraft, id: string, end: 'start' | 'end', to: Vec2): PlanDraft {
  const wall = draft.walls.find((w) => w.id === id);
  if (!wall || dist(wall[end === 'start' ? 'end' : 'start'], to) < 0.15) return draft;
  const moved = { ...wall, [end]: roundPoint(to) };
  const longer = dist(moved.start, moved.end) - dist(wall.start, wall.end);
  const next = { ...draft, walls: draft.walls.map((w) => (w.id === id ? moved : w)) };
  return { ...next, openings: draft.openings.map((o) => (o.wallId === id ? keepInWall(next, { ...o, offset: o.offset + (end === 'start' ? longer : 0) }) : o)) };
}

/** Correct the whole scan by a factor, e.g. after one real measurement. */
export function rescale(draft: PlanDraft, k: number): PlanDraft {
  if (!(k > 0.05 && k < 20)) return draft;
  const size = (v: number) => round2(v * k);
  const point = (p: Vec2) => ({ x: size(p.x), y: size(p.y) });
  const { offset, rotation, scale: s } = draft.placement;
  return {
    ...draft,
    height: round2(draft.height * k, 2),
    walls: draft.walls.map((w) => ({ ...w, start: point(w.start), end: point(w.end), thickness: w.measuredThickness ? size(w.thickness) : w.thickness })),
    openings: draft.openings.map((o) => ({ ...o, offset: size(o.offset), width: size(o.width), height: size(o.height), sillHeight: size(o.sillHeight) })),
    items: draft.items.map((i) => ({ ...i, center: point(i.center), size: { w: size(i.size.w), d: size(i.size.d), h: size(i.size.h) } })),
    roomFloors: draft.roomFloors.map((r) => ({ ...r, at: point(r.at) })),
    placement: { rotation, scale: s * k, offset: { x: offset.x * k, y: offset.y * k, z: offset.z * k } },
  };
}

export const draftToWalls = (draft: PlanDraft): Wall[] =>
  draft.walls.filter((w) => w.include).map(({ id, start, end, thickness }) => ({ id, start, end, thickness, height: draft.height }));

export interface DraftRoom {
  /** Along wall centrelines. */
  boundary: Vec2[];
  /** Along the wall faces: what a tape measure reaches. */
  inner: Vec2[];
  area: number; // of `inner`
}

export function draftRooms(draft: PlanDraft): DraftRoom[] {
  const walls = draftToWalls(draft);
  return detectRooms(walls).map(({ boundary }) => {
    const inner = innerOutline(boundary, walls);
    return { boundary, inner, area: Math.abs(inner.reduce((a, p, i) => a + cross(p, inner[(i + 1) % inner.length]), 0) / 2) };
  });
}

/** Room outline moved in by half a wall thickness on every side. `boundary` has positive area. */
function innerOutline(boundary: Vec2[], walls: Wall[]): Vec2[] {
  const edges: { p: Vec2; dir: Vec2; half: number }[] = [];
  boundary.forEach((a, i) => {
    const b = boundary[(i + 1) % boundary.length];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const wall = walls.find((w) => dist(closestPointOnSegment(mid, w.start, w.end).point, mid) < TOUCH);
    const edge = { p: a, dir: normalize(sub(b, a)), half: (wall?.thickness ?? 0) / 2 };
    const before = edges[edges.length - 1];
    if (before && dot(before.dir, edge.dir) > 0.9999) before.half = Math.max(before.half, edge.half);
    else edges.push(edge);
  });
  if (edges.length > 1 && dot(edges[0].dir, edges[edges.length - 1].dir) > 0.9999) edges.shift();
  const lines = edges.map((e) => ({ p: add(e.p, scale(perp(e.dir), e.half)), dir: e.dir }));
  return lines.map((l, i) => {
    const before = lines[(i - 1 + lines.length) % lines.length];
    return meet(before.p, before.dir, l.p, l.dir) ?? l.p;
  });
}

export interface Dimension {
  length: number;
  /** Label centre, just inside the room, and the direction the text runs. */
  at: Vec2;
  dir: Vec2;
}

/** Inside lengths worth showing per room, labelled clear of furniture. Equal opposite sides appear once. */
export function roomDimensions({ inner }: DraftRoom, items: DraftItem[] = [], inset = 0.2): Dimension[] {
  const covered = (p: Vec2) =>
    items.some((i) => {
      const turned = Math.abs(Math.sin(i.rotation)) > 0.7;
      const [w, d] = turned ? [i.size.d, i.size.w] : [i.size.w, i.size.d];
      return Math.abs(p.x - i.center.x) < w / 2 + inset && Math.abs(p.y - i.center.y) < d / 2 + inset;
    });
  const out: (Dimension & { hidden: boolean })[] = [];
  inner.forEach((a, i) => {
    const b = inner[(i + 1) % inner.length];
    const length = dist(a, b);
    const dir = normalize(sub(b, a));
    if (length < 0.4) return;
    const spots = [0.5, 0.35, 0.65, 0.2, 0.8].map((t) => add(add(a, scale(dir, length * t)), scale(perp(dir), inset)));
    const free = spots.find((p) => !covered(p));
    const side = { length, dir, at: free ?? spots[0], hidden: !free };
    const same = out.findIndex((d) => Math.abs(cross(d.dir, dir)) < 0.02 && Math.abs(d.length - length) < 0.03);
    if (same < 0) out.push(side);
    else if (out[same].hidden && free) out[same] = side;
  });
  return out;
}
