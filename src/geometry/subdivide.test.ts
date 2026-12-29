import { describe, expect, it } from 'vitest';
import { boxCage, catmullClark, edgeKey } from './subdivide';

const radius = (p: number[], i: number) => Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);

describe('catmullClark', () => {
  it('turns each quad into four', () => {
    const m = catmullClark(boxCage(), 2);
    expect(m.faces.length).toBe(6 * 16);
    expect(m.positions.length / 3).toBe(98); // closed quad mesh: V = F + 2
    expect(m.positions.every(Number.isFinite)).toBe(true);
  });
  it('rounds a cube towards a sphere', () => {
    const m = catmullClark(boxCage(), 3);
    const r = Array.from({ length: m.positions.length / 3 }, (_, i) => radius(m.positions, i));
    expect(Math.max(...r) / Math.min(...r)).toBeLessThan(1.25);
  });
  it('keeps creased and boundary edges in place', () => {
    const c = boxCage();
    const all = new Set(c.faces.flatMap((f) => f.map((v, k) => edgeKey(v, f[(k + 1) % 4]))));
    const m = catmullClark(c, 2, all);
    expect(m.positions.slice(0, 3)).toEqual([-0.5, -0.5, 0.5]);
    const open = catmullClark({ positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], faces: [[0, 1, 2, 3]] }, 1);
    expect(open.positions.every((v) => v >= 0 && v <= 1)).toBe(true);
  });
});
