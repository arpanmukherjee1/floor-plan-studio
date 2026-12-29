import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import type { CustomPart, PartShape } from '../types/model';
import { boxCage, edgeKey } from '../geometry/subdivide';
import { buildPart, basicCage } from './buildPart';
import { cageOf, storeCage, withCage } from './geometry/cage';
import { decodeProfile, encodeProfile, smoothProfile } from './geometry/profile';

const part = (shape: PartShape, over: Partial<CustomPart> = {}): CustomPart => ({
  id: 'p', name: 'p', shape, size: { x: 0.4, y: 0.6, z: 0.4 }, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'm', bevel: 0, subdivision: 0, taper: 0, twist: 0, bend: 0, ...over,
});

function volume(g: BufferGeometry): number {
  const p = g.attributes.position.array;
  let s = 0;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.slice(i, i + 9) as unknown as number[];
    s += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return s;
}
const dims = (g: BufferGeometry) => {
  const b = g.boundingBox!;
  return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
};
const mesh = () => storeCage({ ...boxCage(0.4, 0.6, 0.4), creases: new Set<string>() }).mesh;

const SHAPES: PartShape[] = ['box', 'cylinder', 'cone', 'sphere', 'torus', 'lathe', 'extrude', 'mesh'];

describe('buildPart', () => {
  it.each(SHAPES)('%s is closed, faces outwards and fills its size at every setting', (shape) => {
    const extra = shape === 'mesh' ? { mesh: mesh() } : shape === 'torus' ? { size: { x: 0.4, y: 0.1, z: 0.4 } } : {};
    for (const over of [{}, { bevel: 0.03 }, { subdivision: 2 }, { subdivision: 2, bevel: 0.03 }]) {
      const p = part(shape, { ...extra, ...over });
      const g = buildPart(p);
      expect(volume(g), JSON.stringify(over)).toBeGreaterThan(0.0005);
      expect(Array.from(g.attributes.position.array).every(Number.isFinite)).toBe(true);
      expect(Array.from(g.attributes.uv.array).every(Number.isFinite)).toBe(true);
      if (shape === 'mesh' && over.subdivision) continue; // cages keep their size, the surface shrinks inside
      const want = [p.size.x, p.size.y, p.size.z];
      // round shapes are polygons and smoothed profiles may bulge a little
      dims(g).forEach((d, i) => expect(Math.abs(d - want[i])).toBeLessThan(shape === 'lathe' || shape === 'extrude' ? 0.2 : 0.06));
    }
  });

  it('gives the box its exact volume and metric UVs', () => {
    const g = buildPart(part('box'));
    expect(volume(g)).toBeCloseTo(0.4 * 0.6 * 0.4, 6);
    const uv = Array.from(g.attributes.uv.array);
    expect(Math.max(...uv) - Math.min(...uv)).toBeCloseTo(0.6, 5);
    // texture area = surface area
    let area = 0;
    for (let i = 0; i < uv.length; i += 6)
      area += Math.abs((uv[i + 2] - uv[i]) * (uv[i + 5] - uv[i + 1]) - (uv[i + 4] - uv[i]) * (uv[i + 3] - uv[i + 1])) / 2;
    expect(area).toBeCloseTo(2 * (0.24 + 0.24 + 0.16), 5);
  });

  it('keeps a box hard-edged and a sphere smooth', () => {
    const box = buildPart(part('box')).attributes.normal.array;
    for (let i = 0; i < box.length; i += 3) expect(Math.max(...[0, 1, 2].map((k) => Math.abs(box[i + k])))).toBeCloseTo(1);
    const g = buildPart(part('sphere', { size: { x: 1, y: 1, z: 1 } }));
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      const l = Math.hypot(p[i], p[i + 1], p[i + 2]);
      expect((p[i] * n[i] + p[i + 1] * n[i + 1] + p[i + 2] * n[i + 2]) / l).toBeGreaterThan(0.98);
    }
  });

  it('tapers the top, twists and bends', () => {
    const top = (g: BufferGeometry) => {
      const p = g.attributes.position.array, xs: number[] = [];
      for (let i = 0; i < p.length; i += 3) if (p[i + 1] > 0.299) xs.push(Math.hypot(p[i], p[i + 2]));
      return Math.max(...xs);
    };
    expect(top(buildPart(part('box', { taper: 0.5 })))).toBeCloseTo(Math.hypot(0.1, 0.1), 4);
    expect(volume(buildPart(part('box', { twist: 1 })))).toBeCloseTo(0.096, 2);
    const bent = buildPart(part('box', { bend: 1 }));
    expect(bent.boundingBox!.max.z).toBeGreaterThan(0.2);
    expect(volume(bent)).toBeCloseTo(0.096, 2);
  });

  it('keeps creased mesh edges sharp under subdivision', () => {
    const cage = boxCage(1, 1, 1);
    const topEdges = cage.faces[4].map((v, i, f) => edgeKey(v, f[(i + 1) % 4]));
    const size = { x: 1, y: 1, z: 1 };
    const soft = buildPart(part('mesh', { size, subdivision: 3, mesh: storeCage(cage).mesh }));
    const hard = buildPart(part('mesh', { size, subdivision: 3, mesh: storeCage({ ...cage, creases: new Set(topEdges) }).mesh }));
    expect(soft.boundingBox!.max.y).toBeLessThan(0.45);
    expect(hard.boundingBox!.max.y).toBeCloseTo(0.5, 5);
  });

  it('starts mesh editing from every basic shape', () => {
    for (const shape of ['box', 'cylinder', 'cone', 'sphere', 'torus'] as const) {
      const p = part(shape, { size: { x: 0.4, y: 0.2, z: 0.4 } });
      const g = buildPart({ ...p, shape: 'mesh', mesh: storeCage(basicCage(p)).mesh });
      expect(volume(g)).toBeGreaterThan(0.002);
    }
  });
});

describe('cage storage', () => {
  it('round-trips creases and keeps untouched points in place when the size changes', () => {
    const p = part('mesh', { position: { x: 1, y: 0.3, z: 0 }, rotation: { x: 0, y: Math.PI / 2, z: 0 }, mesh: mesh() });
    const cage = cageOf(p);
    cage.creases.add('0_1');
    cage.positions[2] += 0.2; // local +Z is world +X after the quarter turn
    const q = withCage(p, cage);
    expect(cageOf(q).creases.has('0_1')).toBe(true);
    expect(q.size.z).toBeCloseTo(0.6);
    expect(q.position.x).toBeCloseTo(1.1);
  });
});

describe('profiles', () => {
  it('marks corners with doubled points and keeps them sharp', () => {
    const pts = [{ x: 0, y: 0, corner: false }, { x: 1, y: 0, corner: true }, { x: 1, y: 1, corner: false }];
    expect(decodeProfile(encodeProfile(pts))).toEqual(pts);
    const curve = smoothProfile(encodeProfile(pts), 2, false);
    expect(curve.some((p) => p.x === 1 && p.y === 0)).toBe(true);
    expect(curve.every((p) => p.x <= 1.0001 && p.y >= -0.0001)).toBe(true); // both spans stay straight
  });
});
