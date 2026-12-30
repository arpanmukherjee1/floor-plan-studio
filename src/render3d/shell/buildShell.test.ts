import { describe, expect, it } from 'vitest';
import { Box3, Mesh, type BufferGeometry } from 'three';
import type { Opening, Room, Wall } from '../../types/model';
import { buildShell } from './buildShell';
import { shellToObject3D } from './toObject3D';
import type { ShellFloor, ShellNode, ShellOptions } from './types';

const wall = (id: string, x1: number, y1: number, x2: number, y2: number, extra: Partial<Wall> = {}): Wall => ({
  id, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.2, height: 2.7, ...extra,
});
const opening = (id: string, hostWallId: string, kind: Opening['kind'], extra: Partial<Opening> = {}): Opening => ({
  id, hostWallId, kind, offset: 2.5, width: 0.9, height: 2.1, sillHeight: kind === 'window' ? 0.5 : 0, ...extra,
});
const room: Room = {
  id: 'r', name: 'Room', auto: true, areaSqm: 20, floorMaterialId: 'mat.wood.oak', ceilingMaterialId: 'mat.paint.white',
  boundary: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }, { x: 0, y: 4 }],
};
const box = (openings: Opening[] = [], first: Partial<Wall> = {}): ShellFloor => ({
  walls: [wall('a', 0, 0, 5, 0, first), wall('b', 5, 0, 5, 4), wall('c', 5, 4, 0, 4), wall('d', 0, 4, 0, 0)],
  openings, rooms: [room], height: 2.7, index: 0,
});
const OPTS: ShellOptions = { facadeMaterialId: 'mat.brick.red', ceiling: true, topSlab: true, detail: true };

const byId = (nodes: ShellNode[], id: string) => nodes.find((n) => n.ref.id === id)!;
const surfaceArea = (g: BufferGeometry) => {
  const p = (g.index ? g.toNonIndexed() : g).attributes.position.array;
  let sum = 0;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az] = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]];
    const [bx, by, bz] = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    sum += Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2;
  }
  return sum;
};

describe('buildShell', () => {
  it('paints room sides and gives the outside the facade finish', () => {
    const a = byId(buildShell(box(), OPTS), 'a');
    expect(a.parts.find((p) => p.surface === 'left')!.materialId).toBe('mat.paint.white');
    expect(a.parts.find((p) => p.surface === 'right')!.materialId).toBe('mat.brick.red');
  });

  it('lets a chosen finish win on its own side only', () => {
    const a = byId(buildShell(box([], { leftMaterialId: 'mat.paint.sage' }), OPTS), 'a');
    expect(a.parts.find((p) => p.surface === 'left')!.materialId).toBe('mat.paint.sage');
    expect(a.parts.find((p) => p.surface === 'right')!.materialId).toBe('mat.brick.red');
  });

  it('keeps wall UVs in metres and unbroken past an opening', () => {
    const a = byId(buildShell(box([opening('w', 'a', 'window')]), { ...OPTS, topSlab: false }), 'a');
    const g = a.parts.find((p) => p.surface === 'right')!.geometry;
    const { position, uv, normal } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(normal.getZ(i)) < 0.9) continue;
      expect(uv.getX(i)).toBeCloseTo(position.getX(i));
      expect(uv.getY(i)).toBeCloseTo(position.getY(i));
    }
  });

  it('cuts the hole out of the face', () => {
    const area = (openings: Opening[]) =>
      surfaceArea(byId(buildShell(box(openings), { ...OPTS, detail: false }), 'a').parts.find((p) => p.surface === 'left')!.geometry);
    // doors have no plaster reveals, and their hole runs 8 cm below the floor
    expect(area([]) - area([opening('d', 'a', 'door')])).toBeCloseTo(0.9 * 2.18, 3);
  });

  it('builds every style with finite, normalised geometry and one mesh per finish', () => {
    const doors = ['panel', 'flush', 'glazed', 'sliding'].flatMap((style) =>
      [0.8, 1.4, 3].map((width) => opening(`${style}${width}`, 'a', 'door', { style, width, flipHinge: width > 1 })),
    );
    const windows = ['casement', 'grid', 'picture'].map((style) => opening(style, 'b', 'window', { style, width: 1.8 }));
    for (const o of [...doors, ...windows]) {
      const node = byId(buildShell(box([o]), OPTS), o.id);
      const all = [node, ...(node.leaves ?? [])];
      for (const { parts } of all) expect(parts.length).toBeLessThanOrEqual(6);
      for (const { geometry: g } of all.flatMap((n) => n.parts)) {
        expect(g.attributes.position.array.every(Number.isFinite)).toBe(true);
        expect(g.attributes.uv.array.every(Number.isFinite)).toBe(true);
        const n = g.attributes.normal;
        for (let i = 0; i < n.count; i += 7) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 1);
      }
    }
  });

  it('hangs an inside door as the plan symbol shows it', () => {
    const inside = (extra: Partial<Opening>) => {
      const f = box([opening('d', 'a', 'door', extra)]);
      const nodes = buildShell({ ...f, rooms: [] }, { ...OPTS, detail: false });
      const g = shellToObject3D([byId(nodes, 'd')], [], 'flat');
      return new Box3().setFromObject(g);
    };
    expect(inside({}).max.z).toBeGreaterThan(0.8); // opens to the left side of the wall
    expect(inside({ flipFacing: true }).min.z).toBeLessThan(-0.8);
  });

  it('hangs front doors shut on the centre line, in daylight outside and lamplight inside', () => {
    for (const flipFacing of [false, true]) {
      const door = byId(buildShell(box([opening('d', 'a', 'door', { style: 'flush', materialId: 'mat.wood.black', flipFacing })]), OPTS), 'd');
      const leaf = door.leaves![0].parts.find((p) => p.materialId === 'mat.wood.black')!.geometry.attributes.position;
      // the middle of the opening holds nothing but the leaf's two faces
      const zs = Array.from({ length: leaf.count }, (_, i) => i).filter((i) => Math.abs(leaf.getX(i)) < 0.42 && leaf.getY(i) < 2).map((i) => leaf.getZ(i));
      expect(Math.min(...zs)).toBeCloseTo(-0.03, 2);
      expect(Math.max(...zs)).toBeCloseTo(0.01, 2);
    }
  });

  it('is far lighter without detail', () => {
    const count = (detail: boolean) =>
      buildShell(box([opening('d', 'a', 'door'), opening('w', 'b', 'window')]), { ...OPTS, detail })
        .flatMap((n) => [n, ...(n.leaves ?? [])]).flatMap((n) => n.parts).reduce((s, p) => s + p.geometry.attributes.position.count / 3, 0);
    expect(count(false)).toBeLessThan(count(true) / 3);
  });

  it('tags objects for picking', () => {
    const root = shellToObject3D(buildShell(box(), OPTS), [], 'flat');
    const wallGroup = root.children.find((c) => c.userData.ref.id === 'a')!;
    expect(wallGroup.userData.ref).toEqual({ type: 'wall', id: 'a' });
    expect(wallGroup.children.filter((m) => m instanceof Mesh && m.userData.surface === 'left')).toHaveLength(1);
  });

  it('extends upper storeys down over the slab', () => {
    const nodes = buildShell({ ...box(), index: 1 }, OPTS);
    const bounds = new Box3().setFromObject(shellToObject3D([byId(nodes, 'a')], [], 'flat'));
    expect(bounds.min.y).toBeCloseTo(-0.2);
  });
});
