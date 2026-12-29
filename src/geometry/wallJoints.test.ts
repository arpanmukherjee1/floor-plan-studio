import { describe, expect, it } from 'vitest';
import type { Vec2, Wall } from '../types/model';
import { resolveWallJoints } from './wallJoints';

const wall = (id: string, x1: number, y1: number, x2: number, y2: number, thickness = 0.2): Wall => ({
  id,
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness,
  height: 2.7,
});

function area(poly: Vec2[]): number {
  return Math.abs(poly.reduce((sum, p, i) => sum + p.x * poly[(i + 1) % poly.length].y - poly[(i + 1) % poly.length].x * p.y, 0) / 2);
}
const totalArea = (walls: Wall[]) => [...resolveWallJoints(walls).values()].reduce((s, j) => s + area(j.outline), 0);

describe('resolveWallJoints', () => {
  it('leaves a lone wall square with two end faces', () => {
    const j = resolveWallJoints([wall('a', 0, 0, 4, 0)]).get('a')!;
    expect(j.ends).toHaveLength(2);
    expect(area(j.outline)).toBeCloseTo(0.8);
    expect(j.left[0]).toMatchObject({ a0: 0, a1: 4 });
  });

  it('mitres a square corner without overlap', () => {
    const walls = [wall('a', 0, 0, 4, 0), wall('b', 4, 0, 4, 3)];
    const j = resolveWallJoints(walls).get('a')!;
    expect(j.left[0].a1).toBeCloseTo(3.9); // inner side
    expect(j.right[0].a1).toBeCloseTo(4.1); // outer side
    expect(j.left[0].slope1).toBeCloseTo(-1);
    // two 0.2 thick walls minus shared corner = L-shape area
    expect(totalArea(walls)).toBeCloseTo(4.1 * 0.2 + 2.9 * 0.2);
  });

  it('fills a closed rectangle exactly, whatever the drawing direction', () => {
    const walls = [wall('a', 0, 0, 5, 0), wall('b', 5, 4, 5, 0), wall('c', 5, 4, 0, 4), wall('d', 0, 0, 0, 4)];
    expect(totalArea(walls)).toBeCloseTo(5.2 * 4.2 - 4.8 * 3.8);
  });

  it('stops a T branch at the face and splits only that face', () => {
    const walls = [wall('main', 0, 0, 6, 0), wall('branch', 2, 0, 2, 3, 0.1)];
    const joints = resolveWallJoints(walls);
    const main = joints.get('main')!;
    expect(main.left).toHaveLength(2);
    expect(main.right).toHaveLength(1);
    expect(main.left[0].a1).toBeCloseTo(1.95);
    expect(main.left[0].draw1).toBeCloseTo(2);
    expect(main.left[1].a0).toBeCloseTo(2.05);
    expect(joints.get('branch')!.left[0].a0).toBeCloseTo(0.1);
    expect(totalArea(walls)).toBeCloseTo(6 * 0.2 + 2.9 * 0.1);
  });

  it('keeps several branches on one wall apart', () => {
    const main = resolveWallJoints([wall('m', 0, 0, 9, 0), wall('b1', 6, 0, 6, 3), wall('b2', 3, 0, 3, 3)]).get('m')!;
    expect(main.left.map((s) => [s.a0, s.a1].map((v) => +v.toFixed(3)))).toEqual([[0, 2.9], [3.1, 5.9], [6.1, 9]]);
  });

  it('works at odd angles: mitre points coincide', () => {
    const a = wall('a', 0, 0, 4, 0);
    const b = wall('b', 4, 0, 6, 1.5);
    const j = resolveWallJoints([a, b]);
    const onA = { x: j.get('a')!.left[0].a1, y: 0.1 };
    const s = j.get('b')!.left[0].a0;
    const onB = { x: 4 + 0.8 * s - 0.6 * 0.1, y: 0.6 * s + 0.8 * 0.1 };
    expect(onB.x).toBeCloseTo(onA.x);
    expect(onB.y).toBeCloseTo(onA.y);
  });

  it('blunts very sharp corners and closes the cut', () => {
    const j = resolveWallJoints([wall('a', 0, 0, 4, 0), wall('b', 4, 0, 0, 0.6)]);
    expect(Math.max(...j.get('a')!.outline.map((p) => p.x))).toBeLessThan(4.35);
    expect([...j.values()].flatMap((x) => x.ends)).toHaveLength(3); // two free ends + the cut
  });

  it('closes the step between a thick and a thin wall in line', () => {
    const j = resolveWallJoints([wall('a', 0, 0, 4, 0, 0.3), wall('b', 4, 0, 8, 0, 0.1)]);
    expect(j.get('a')!.ends).toHaveLength(3); // free end + a step on each side
    expect(j.get('b')!.ends).toHaveLength(1);
  });
});
