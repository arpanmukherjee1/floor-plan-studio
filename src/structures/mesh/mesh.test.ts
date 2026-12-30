import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { StructuralMember, SurfaceMarking } from '../../types/model';
import { dashes, lineStrips } from '../markingShapes';
import { buildMarkings } from './markingGeometry';
import { buildMembers } from './memberGeometry';

const member = (patch: Partial<StructuralMember>): StructuralMember => ({ id: 'm', kind: 'beam', from: { x: 0, y: 4, z: 0 }, to: { x: 10, y: 4, z: 0 }, section: { shape: 'I', w: 0.2, d: 0.6 }, materialId: 'x', ...patch });
const bounds = (m: StructuralMember) => new Box3().setFromBufferAttribute(buildMembers([m]).geometry.attributes.position as never).getSize(new Vector3());

/** Signed volume: positive when every face looks outwards. */
function volume(m: StructuralMember): number {
  const p = buildMembers([m]).geometry.attributes.position;
  let v = 0;
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p as never, i + k).sub(new Vector3(m.from.x, m.from.y, m.from.z)));
    v += a.dot(b.cross(c)) / 6;
  }
  return v;
}

describe('members', () => {
  it('have the depth of the section upright', () => {
    const s = bounds(member({}));
    expect([s.x, s.y, s.z].map((n) => +n.toFixed(3))).toEqual([10, 0.6, 0.2]);
    const lattice = bounds(member({ section: { shape: 'truss', w: 0.12, d: 1.2 } }));
    expect(lattice.y).toBeCloseTo(1.2, 2);
  });
  it('columns turn with the plan', () => {
    const col = member({ kind: 'column', from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 6, z: 0 } });
    expect(bounds(col).z).toBeCloseTo(0.6);
    expect(bounds({ ...col, rotation: Math.PI / 2 }).x).toBeCloseTo(0.6);
  });
  it('face outwards whichever way they run', () => {
    const rect = { shape: 'rect' as const, w: 0.3, d: 0.5 };
    for (const [from, to] of [[[0, 0, 0], [4, 0, 0]], [[4, 0, 0], [0, 0, 0]], [[0, 0, 0], [0, 0, 4]], [[0, 0, 0], [0, 4, 0]], [[0, 4, 0], [0, 0, 0]], [[0, 0, 0], [2, 3, 1]]]) {
      const at = ([x, y, z]: number[]) => ({ x, y, z });
      const m = member({ from: at(from), to: at(to), section: rect });
      const l = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
      expect(volume(m)).toBeCloseTo(l * 0.15, 3);
      expect(volume({ ...m, kind: 'column', section: { shape: 'round', w: 0.3, d: 0.3 } })).toBeGreaterThan(l * 0.06);
    }
  });
  it('knows whose triangle was hit', () => {
    const { geometry, memberAt } = buildMembers([member({ id: 'a' }), member({ id: 'b', section: { shape: 'rect', w: 1, d: 1 } })]);
    const faces = geometry.attributes.position.count / 3;
    expect(memberAt(0)?.id).toBe('a');
    expect(memberAt(faces - 1)?.id).toBe('b');
    expect(memberAt(faces - 13)?.id).toBe('a');
  });
});

const marking = (patch: Partial<SurfaceMarking>): SurfaceMarking => ({ id: 'l', name: 'l', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], closed: false, filled: false, width: 0.1, color: '#ffffff', ...patch });

describe('markings', () => {
  it('mitre corners', () => {
    const box = lineStrips(marking({ closed: true, points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }] }));
    const xs = box.flat().map((p) => p.x);
    expect(Math.min(...xs)).toBeCloseTo(-0.05);
    expect(Math.max(...xs)).toBeCloseTo(4.05);
  });
  it('dash evenly, starting and ending with paint', () => {
    const d = dashes([{ x: 0, y: 0 }, { x: 10, y: 0 }], false, 1);
    expect(d[0][0].x).toBe(0);
    expect(d.at(-1)!.at(-1)!.x).toBeCloseTo(10);
    const painted = d.reduce((s, p) => s + p.at(-1)!.x - p[0].x, 0);
    expect(painted).toBeGreaterThan(4.5);
    expect(painted).toBeLessThan(6);
  });
  it('face up, lie on what is below them, and later colours lie on top', () => {
    const zone = { id: 'z', kind: 'pitch' as const, name: '', height: 0.02, materialId: '', boundary: [{ x: -5, y: -5 }, { x: 15, y: -5 }, { x: 15, y: 5 }, { x: -5, y: 5 }] };
    const [white, red] = buildMarkings([marking({}), marking({ color: '#ff0000', filled: true, closed: true, points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] })], [zone], []);
    const y = (g: typeof white) => g.geometry.attributes.position.getY(0);
    expect(y(white)).toBeGreaterThan(-0.05 + 0.02);
    expect(y(red)).toBeGreaterThan(y(white));
    for (const g of [white, red]) {
      const p = g.geometry.attributes.position;
      const [a, b, c] = [0, 1, 2].map((i) => new Vector3().fromBufferAttribute(p as never, i));
      expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0);
    }
  });
});
