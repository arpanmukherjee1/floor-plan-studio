import { describe, expect, it } from 'vitest';
import { boxCage, edgeKey } from '../../geometry/subdivide';
import type { EditCage } from './cage';
import { bevelFaces, deleteElements, extrudeFaces, fillHole, insetFaces, loopCut, mapVertices, selectedVertices, toggleCrease } from './cageOps';

const cube = (): EditCage => ({ ...boxCage(), creases: new Set() });
const euler = (c: EditCage) => {
  const edges = new Set(c.faces.flatMap((f) => f.map((v, i) => edgeKey(v, f[(i + 1) % f.length]))));
  return c.positions.length / 3 - edges.size + c.faces.length;
};
const volume = (c: EditCage) =>
  c.faces.reduce((s, f) => {
    for (let i = 1; i + 1 < f.length; i++) {
      const [a, b, d] = [f[0], f[i], f[i + 1]].map((v) => c.positions.slice(v * 3, v * 3 + 3));
      s += (a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    }
    return s;
  }, 0);

describe('cage operations', () => {
  it('extrudes one face and a region of faces, staying closed', () => {
    const one = extrudeFaces(cube(), [0], 0.5);
    expect(volume(one)).toBeCloseTo(1.5);
    expect(euler(one)).toBe(2);
    const { cage } = loopCut(cube(), edgeKey(0, 1));
    const front = cage.faces.flatMap((f, i) => (f.every((v) => cage.positions[v * 3 + 2] > 0.4) ? [i] : []));
    expect(front).toHaveLength(2);
    const both = extrudeFaces(cage, front, 1);
    expect(volume(both)).toBeCloseTo(2);
    expect(euler(both)).toBe(2);
  });
  it('insets by a real distance and bevels by lifting the inset', () => {
    const c = insetFaces(cube(), [0], 0.1);
    expect(c.faces).toHaveLength(10);
    expect(c.positions.slice(24, 27).map((v) => +v.toFixed(4))).toEqual([-0.4, -0.4, 0.5]);
    expect(volume(c)).toBeCloseTo(1);
    expect(volume(bevelFaces(cube(), [0], 0.1))).toBeGreaterThan(1);
  });
  it('cuts a closed loop around the cube', () => {
    const { cage, edges } = loopCut(cube(), edgeKey(0, 1), 0.25);
    expect(cage.faces).toHaveLength(10);
    expect(edges).toHaveLength(4);
    expect(euler(cage)).toBe(2);
    expect(volume(cage)).toBeCloseTo(1);
    const xs = new Set(edges.flatMap((k) => k.split('_').map((v) => cage.positions[Number(v) * 3])));
    expect([...xs]).toEqual([-0.25]);
  });
  it('deletes and refills a face', () => {
    const open = deleteElements(cube(), 'face', new Set(['0']));
    expect(open.faces).toHaveLength(5);
    const back = fillHole(open, edgeKey(0, 1));
    expect(back.faces).toHaveLength(6);
    expect(volume(back)).toBeCloseTo(1);
    expect(deleteElements(cube(), 'vertex', new Set(['0'])).positions).toHaveLength(21);
  });
  it('moves vertices and toggles creases without touching the input', () => {
    const c = cube();
    const moved = mapVertices(c, selectedVertices(c, 'face', new Set(['0'])), ([x, y, z]) => [x, y, z + 1]);
    expect(volume(moved)).toBeCloseTo(2);
    expect(volume(c)).toBeCloseTo(1);
    const k = edgeKey(0, 1);
    const sharp = toggleCrease(c, [k]);
    expect(sharp.creases.has(k)).toBe(true);
    expect(toggleCrease(sharp, [k]).creases.size).toBe(0);
  });
});
