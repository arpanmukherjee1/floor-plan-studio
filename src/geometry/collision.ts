import type { Opening, StructuralMember, Vec2, Wall } from '../types/model';
import { closestPointOnSegment, normalize, sub } from './vec';
import { wallLength } from './walls';

export interface CollSeg {
  a: Vec2;
  b: Vec2;
  half: number; // half thickness
}

/**
 * Build horizontal collision segments for first-person walking. Door spans are removed
 * (walkable), like open passages; windows remain solid (you can't walk through a window).
 */
export function wallCollisionSegments(walls: Wall[], openings: Opening[]): CollSeg[] {
  const byWall = new Map<string, Opening[]>();
  for (const o of openings) {
    if (o.kind === 'window' || o.sillHeight > 0.2) continue; // doors and open passages are walkable
    const list = byWall.get(o.hostWallId) ?? [];
    list.push(o);
    byWall.set(o.hostWallId, list);
  }

  const segs: CollSeg[] = [];
  for (const w of walls) {
    const len = wallLength(w);
    if (len < 1e-4) continue;
    const dir = normalize(sub(w.end, w.start));
    const doors = (byWall.get(w.id) ?? [])
      .map((o) => ({ o0: Math.max(0, o.offset - o.width / 2), o1: Math.min(len, o.offset + o.width / 2) }))
      .filter((s) => s.o1 > s.o0)
      .sort((p, q) => p.o0 - q.o0);

    const pointAt = (d: number): Vec2 => ({ x: w.start.x + dir.x * d, y: w.start.y + dir.y * d });
    let cursor = 0;
    for (const d of doors) {
      if (d.o0 > cursor + 1e-4) segs.push({ a: pointAt(cursor), b: pointAt(d.o0), half: w.thickness / 2 });
      cursor = Math.max(cursor, d.o1);
    }
    if (cursor < len - 1e-4) segs.push({ a: pointAt(cursor), b: pointAt(len), half: w.thickness / 2 });
  }
  return segs;
}

/** Columns that stand in the way at walking height. */
export function columnSegments(members: StructuralMember[] = []): CollSeg[] {
  return members
    .filter((m) => m.kind === 'column' && Math.min(m.from.y, m.to.y) < 1 && Math.max(m.from.y, m.to.y) > 0.5)
    .map((m) => ({ a: { x: m.from.x, y: m.from.z }, b: { x: m.from.x + 1e-3, y: m.from.z }, half: Math.max(m.section.w, m.section.d) / 2 }));
}

/**
 * Push a moving circle out of any segment it penetrates. Iterates a couple of times to
 * resolve corners. Returns the corrected position.
 */
export function resolveCollision(pos: Vec2, radius: number, segs: CollSeg[], iterations = 2): Vec2 {
  let p = { x: pos.x, y: pos.y };
  for (let it = 0; it < iterations; it++) {
    let moved = false;
    for (const s of segs) {
      const minDist = radius + s.half;
      const { point } = closestPointOnSegment(p, s.a, s.b);
      const dx = p.x - point.x;
      const dy = p.y - point.y;
      const d = Math.hypot(dx, dy);
      if (d < minDist) {
        if (d > 1e-6) {
          const push = (minDist - d) / d;
          p = { x: p.x + dx * push, y: p.y + dy * push };
        } else {
          // exactly on the line: push along the segment normal
          const dir = normalize(sub(s.b, s.a));
          p = { x: p.x - dir.y * minDist, y: p.y + dir.x * minDist };
        }
        moved = true;
      }
    }
    if (!moved) break;
  }
  return p;
}
