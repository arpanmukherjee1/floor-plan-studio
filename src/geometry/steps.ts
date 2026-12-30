import type { StructuralMember, Vec2 } from '../types/model';

/** Terraces of a stand as things to walk up. */

export interface Step {
  a: Vec2;
  /** Unit vector along the row, and its length. */
  dir: Vec2;
  length: number;
  half: number;
  /** m above the floor. */
  top: number;
}

const CLIMB = 0.95; // m, the highest edge a visitor gets up (front row of a large stand)

export function stepsOf(members: StructuralMember[] = []): Step[] {
  return members.filter((m) => m.kind === 'step').map((m) => {
    const [dx, dy] = [m.to.x - m.from.x, m.to.z - m.from.z];
    const length = Math.hypot(dx, dy) || 1e-6;
    return { a: { x: m.from.x, y: m.from.z }, dir: { x: dx / length, y: dy / length }, length, half: m.section.w / 2, top: m.from.y + m.section.d / 2 };
  });
}

/** Height a person at `p` stands at, coming from `current`: the highest step they can get onto. */
export function standingHeight(steps: Step[], p: Vec2, current: number): number {
  let best = 0;
  for (const s of steps) {
    if (s.top <= best || s.top > current + CLIMB) continue;
    const [x, y] = [p.x - s.a.x, p.y - s.a.y];
    const along = x * s.dir.x + y * s.dir.y;
    if (along >= 0 && along <= s.length && Math.abs(y * s.dir.x - x * s.dir.y) <= s.half + 0.01) best = s.top;
  }
  return best;
}
