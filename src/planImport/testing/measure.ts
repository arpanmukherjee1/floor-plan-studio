import type { FoundPlan } from '../types';
import { frame, type TestPlan } from './testPlans';
import { toDraft } from '../toDraft';
import { draftRooms } from '../../scan/review/draftOps';
import { dist, lerp } from '../../geometry/vec';
import type { PlanDraft } from '../../scan/types';
import type { Vec2 } from '../../types/model';

/** Compares a found plan with the truth, both with the building's top left corner at 0,0. Results in cm. */

export interface Report {
  rooms: number;
  walls: number;
  cornerMean: number;
  cornerMax: number;
  thicknessMax: number;
  missed: string[];
  wrongKind: string[];
  extra: number;
  openingShiftMax: number;
  openingWidthMax: number;
  wrongSwing: string[];
}

export function measure(plan: TestPlan, found: FoundPlan, metresPerPixel: number): Report {
  return compare(plan, toDraft(found, { metresPerPixel, source: 'typed', reason: '', trusted: true }));
}

export function compare(plan: TestPlan, draft: PlanDraft): Report {
  const corners = draft.walls.flatMap((x) => [x.start, x.end]);
  const off = plan.walls.flatMap((x) => [x.a, x.b]).map(([x, y]) => Math.min(9.99, ...corners.map((c) => dist(c, { x, y }))));
  const openings = draft.openings.map((o) => {
    const wall = draft.walls.find((x) => x.id === o.wallId)!;
    return { ...o, at: lerp(wall.start, wall.end, o.offset / dist(wall.start, wall.end)), wall };
  });
  const missed: string[] = [];
  const wrongKind: string[] = [];
  const wrongSwing: string[] = [];
  const used = new Set<string>();
  let [shift, width] = [0, 0];
  for (const t of plan.openings) {
    const at = frame(plan.walls[t.wall]).point(t.at, 0);
    const name = `${t.kind} ${t.at} on wall ${t.wall}`;
    const near = openings.filter((o) => !used.has(o.id)).sort((a, b) => dist(a.at, at) - dist(b.at, at))[0];
    if (!near || dist(near.at, at) > 0.4) {
      missed.push(name);
      continue;
    }
    used.add(near.id);
    if (near.kind !== t.kind) wrongKind.push(name);
    else if (t.kind === 'door' && (!!near.flipHinge !== !!t.flipHinge || !!near.flipFacing !== !!t.flipFacing)) wrongSwing.push(name);
    shift = Math.max(shift, dist(near.at, at));
    width = Math.max(width, Math.abs(near.width - t.width));
  }
  const thickness = plan.walls.map((x) => {
    const mid: Vec2 = { x: (x.a[0] + x.b[0]) / 2, y: (x.a[1] + x.b[1]) / 2 };
    const same = draft.walls.filter((f) => Math.abs(f.start.x - f.end.x) < 0.01 === (x.a[0] === x.b[0]));
    const hit = same.sort((p, q) => distanceTo(p, mid) - distanceTo(q, mid))[0];
    return hit ? Math.abs(hit.thickness - x.t) : 9.99;
  });
  const cm = (m: number) => Math.round(m * 1000) / 10;
  return {
    rooms: draftRooms(draft).length,
    walls: draft.walls.length,
    cornerMean: cm(off.reduce((s, x) => s + x, 0) / off.length),
    cornerMax: cm(Math.max(...off)),
    thicknessMax: cm(Math.max(...thickness)),
    missed,
    wrongKind,
    extra: openings.length - used.size,
    openingShiftMax: cm(shift),
    openingWidthMax: cm(width),
    wrongSwing,
  };
}

function distanceTo(w: { start: Vec2; end: Vec2 }, p: Vec2): number {
  const l = dist(w.start, w.end) || 1;
  const t = Math.max(0, Math.min(1, ((p.x - w.start.x) * (w.end.x - w.start.x) + (p.y - w.start.y) * (w.end.y - w.start.y)) / (l * l)));
  return dist(p, lerp(w.start, w.end, t));
}
