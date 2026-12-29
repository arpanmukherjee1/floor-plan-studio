import { describe, expect, it } from 'vitest';
import { BUILTIN_MATERIALS } from '../../catalog/materials';
import { customObjectSize, partsExtents } from '../bounds';
import { buildPart } from '../buildPart';
import { PRESETS } from '../model/partFactory';
import { mirrorPart, radialArray, linearArray, alignParts, dropToFloor } from '../model/partOps';
import { TEMPLATES, objectFromTemplate } from './index';

const SHEETS = /leaves/i;
const signedVolume = (p: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < p.length; i += 9)
    s += (p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) + p[i + 1] * (p[i + 5] * p[i + 6] - p[i + 3] * p[i + 8]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])) / 6;
  return s;
};

describe('templates', () => {
  it.each(TEMPLATES.map((t) => [t.name, t] as const))('%s stands on the floor and is made of solid parts', (_, t) => {
    const { object, materials } = objectFromTemplate(t);
    const known = new Set([...BUILTIN_MATERIALS, ...materials].map((m) => m.id));
    let triangles = 0;
    for (const p of object.parts) {
      expect(known.has(p.materialId), p.materialId).toBe(true);
      const g = buildPart(p);
      triangles += g.attributes.position.count / 3;
      if (!SHEETS.test(p.name)) expect(signedVolume(g.attributes.position.array), p.name).toBeGreaterThan(0);
    }
    expect(triangles).toBeLessThan(90_000);
    const e = partsExtents(object.parts);
    expect(Math.abs(e.min[1])).toBeLessThan(0.02);
    expect(Math.abs(e.min[0] + e.max[0])).toBeLessThan(0.12);
    expect(customObjectSize(object).h).toBeGreaterThan(0.2);
  });
  it('presets stand on the floor', () => {
    for (const p of PRESETS) expect(partsExtents([p.make('m')]).min[1]).toBeCloseTo(0, 1);
  });
});

describe('part operations', () => {
  const part = () => ({ ...PRESETS.find((p) => p.id === 'box')!.make('m'), position: { x: 0.5, y: 0.2, z: 0.1 }, rotation: { x: 0.2, y: 0.5, z: -0.3 } });
  it('mirrors extents', () => {
    const a = partsExtents([part()]), b = partsExtents([mirrorPart(part(), 'x')]), c = partsExtents([mirrorPart(part(), 'z')]);
    expect(b.min[0]).toBeCloseTo(-a.max[0]);
    expect(b.max[2]).toBeCloseTo(a.max[2]);
    expect(c.min[2]).toBeCloseTo(-a.max[2]);
    expect(c.max[1]).toBeCloseTo(a.max[1]);
  });
  it('arrays in a line and around the centre', () => {
    const line = linearArray([part()], 3, { x: 0.5, y: 0, z: 0 });
    expect(line.map((p) => p.position.x)).toEqual([1, 1.5]);
    const ring = radialArray([part()], 4);
    expect(ring).toHaveLength(3);
    // half a turn = mirrored in both planes
    const e = partsExtents([ring[1]]), a = partsExtents([part()]);
    expect(e.min[0]).toBeCloseTo(-a.max[0]);
    expect(e.max[1]).toBeCloseTo(a.max[1]);
  });
  it('aligns and drops', () => {
    const [a, b] = alignParts([part(), { ...part(), position: { x: 2, y: 1, z: 0 } }], 'x', 'min');
    expect(partsExtents([a]).min[0]).toBeCloseTo(partsExtents([b]).min[0]);
    expect(partsExtents(dropToFloor([part()])).min[1]).toBeCloseTo(0);
  });
});
