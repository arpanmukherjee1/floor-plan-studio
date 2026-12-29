import { beforeAll, describe, expect, it } from 'vitest';
import { detectRooms } from '../geometry/rooms';
import { dist } from '../geometry/vec';
import { ScanPaints } from './convert/finishes';
import { orientScan } from './files/orientScan';
import { scanToPlan, scanToPlanPoint } from './scanToPlan';
import { addBox, asScan, roomMesh } from './testing/boxRoomMesh';
import { DEMO } from './testing/demoFlat';
import { recordDemoScan } from './testing/demoScan';
import { toScanSpace } from './testing/demoWalk';
import type { DraftWall, PlanDraft } from './types';

const included = <T extends { include: boolean }>(list: T[]) => list.filter((e) => e.include);
const length = (w: DraftWall) => dist(w.start, w.end);
const roomsOf = (d: PlanDraft) =>
  detectRooms(included(d.walls).map((w) => ({ ...w, height: d.height }))).sort((a, b) => a.areaSqm - b.areaSqm);

/**
 * The real pipeline on simulated phone data (see testing/demoWalk.ts): noisy depth frames of a furnished
 * two-room flat, scanned from a start pose that is not square to the walls.
 */
describe.each(['room', 'walkthrough'] as const)('simulated walk, %s mode', (mode) => {
  let plan: PlanDraft;
  /** Demo-world point on the finished plan. */
  let truth: (x: number, z: number) => { x: number; y: number };

  beforeAll(async () => {
    plan = scanToPlan(await recordDemoScan(mode, { withPhotos: mode === 'room' })); // photos are the slow part
    truth = (x, z) => {
      const p = scanToPlanPoint(toScanSpace(x, 0, z), plan.placement);
      return { x: p[0], y: p[2] };
    };
  }, 200_000); // several seconds of ray tracing, much more on a busy machine

  it('gets every wall within 5 cm', () => {
    const walls = included(plan.walls);
    expect(walls).toHaveLength(5);
    const { living: L, bedroom: B, outerWall: T, partition } = DEMO;
    const wide = B.x1 - L.x0 + T;
    const deep = L.z1 - L.z0 + T;
    const lengths = walls.map(length).sort((a, b) => a - b);
    [deep, deep, deep, wide, wide].forEach((want, i) => expect(Math.abs(lengths[i] - want)).toBeLessThan(0.05));
    const middle = walls.find((w) => w.measuredThickness)!;
    expect(Math.abs(middle.thickness - partition)).toBeLessThan(0.05);
    expect(Math.abs(plan.height - DEMO.height)).toBeLessThan(0.05);
    // walls are where they should be, not just the right size
    const corner = truth(L.x0 - T / 2, L.z0 - T / 2);
    expect(dist(corner, { x: 0, y: 0 })).toBeLessThan(0.05);
  });

  it('closes both rooms', () => {
    expect(roomsOf(plan)).toHaveLength(2);
  });

  it('finds both doors and both windows', () => {
    const found = included(plan.openings).map((o) => {
      const w = plan.walls.find((x) => x.id === o.wallId)!;
      const t = o.offset / length(w);
      return { ...o, x: w.start.x + (w.end.x - w.start.x) * t, y: w.start.y + (w.end.y - w.start.y) * t };
    });
    expect(found).toHaveLength(4);
    for (const o of DEMO.openings) {
      const mid = (o.from + o.to) / 2;
      const at = o.wall === 'north' ? truth(mid, 0) : o.wall === 'south' ? truth(mid, DEMO.living.z1) : truth(DEMO.living.x1, mid);
      const hit = found.find((f) => dist(f, at) < 0.25);
      expect(hit?.kind, `${o.kind} in ${o.wall}`).toBe(o.kind);
      expect(Math.abs(hit!.width - (o.to - o.from))).toBeLessThan(0.15);
      expect(Math.abs(hit!.sillHeight - o.bottom)).toBeLessThan(0.1);
    }
  });

  it('recognises the furniture and which way it faces', () => {
    const facing = { '+z': 0, '-x': Math.PI / 2, '-z': Math.PI, '+x': -Math.PI / 2 };
    const right = DEMO.furniture.filter((f) => {
      const item = included(plan.items).find((i) => dist(i.center, truth(f.x, f.z)) < 0.2);
      // by shape alone a nightstand and a side table are the same thing; a marker tells them apart
      const same = item?.catalogItemId === f.id || (f.id === 'nightstand' && item?.catalogItemId === 'side.table');
      if (!item || !same) return false;
      const symmetric = f.id.endsWith('table');
      return symmetric || Math.cos(item.rotation - facing[f.facing]) > 0.99;
    });
    expect(right.map((f) => f.id)).toEqual(expect.arrayContaining(['sofa.3seat', 'bed.double', 'wardrobe', 'dining.table', 'coffee.table', 'tv.unit']));
    expect(right.length).toBe(DEMO.furniture.length);
    expect(included(plan.items).length).toBeLessThanOrEqual(DEMO.furniture.length + 1);
  });

  it.runIf(mode === 'room')('picks finishes from the photos', () => {
    expect(plan.floorMaterialId).toBe('mat.wood.oak');
    const paints = plan.walls.flatMap((w) => [w.leftMaterialId, w.rightMaterialId]);
    expect(paints).toContain('mat.paint.sage');
    const finish = (id: string) => plan.items.find((i) => i.catalogItemId === id)?.finish?.body;
    expect(finish('sofa.3seat')).toBe('mat.fabric.gray');
    expect(finish('wardrobe')).toBe('mat.lacquer.white');
    expect(finish('dining.table')).toBe('mat.wood.oakveneer');
  });
});

describe('scanned colours', () => {
  it('keeps to the palette when it is close and makes a paint when it is not', () => {
    const paints = new ScanPaints();
    expect(paints.match([240, 238, 232])).toBe('mat.paint.white');
    const blue = paints.match([150, 185, 215]);
    expect(paints.made).toMatchObject([{ id: blue, category: 'paint', flatColor: '#96b9d7' }]);
    expect(paints.match([153, 186, 213])).toBe(blue); // the next wall in the same colour
  });
});

describe('meshes from other apps', () => {
  const L_SHAPE: [number, number][] = [[0, 0], [5, 0], [5, 3], [3, 3], [3, 5], [0, 5]];

  it('handles an L-shaped room with a door and a window', () => {
    const mesh = roomMesh(L_SHAPE, 2.5, [
      { edge: 0, from: 1, to: 2.4, bottom: 0.9, top: 2 },
      { edge: 5, from: 1, to: 1.9, bottom: 0, top: 2.1 },
    ]);
    const plan = scanToPlan(asScan(mesh));
    expect(included(plan.walls)).toHaveLength(6);
    expect(roomsOf(plan)).toHaveLength(1);
    expect(included(plan.openings).map((o) => o.kind).sort()).toEqual(['door', 'window']);
    expect(plan.height).toBeCloseTo(2.5, 1);
  });

  it('keeps an angled wall at its angle', () => {
    const plan = scanToPlan(asScan(roomMesh([[0, 0], [4, 0], [5.5, 1.5], [5.5, 5], [0, 5]], 2.6)));
    expect(roomsOf(plan)).toHaveLength(1);
    const angled = plan.walls.filter((w) => Math.abs(w.start.x - w.end.x) > 0.2 && Math.abs(w.start.y - w.end.y) > 0.2);
    expect(angled).toHaveLength(1);
    expect(Math.abs(Math.abs((angled[0].end.y - angled[0].start.y) / (angled[0].end.x - angled[0].start.x)) - 1)).toBeLessThan(0.05);
  });

  it('keeps a real step in a wall, such as a chimney breast', () => {
    const plan = scanToPlan(asScan(roomMesh([[0, 0], [1.5, 0], [1.5, 0.12], [3, 0.12], [3, 0], [5, 0], [5, 4], [0, 4]], 2.6, [], { noise: 0.005 })));
    const faces = included(plan.walls).filter((w) => w.start.y === w.end.y && w.start.y < 1).map((w) => w.start.y);
    expect(Math.max(...faces) - Math.min(...faces)).toBeCloseTo(0.12, 1);
    expect(roomsOf(plan).length).toBeGreaterThanOrEqual(1);
  });

  it('works without a ceiling and says the height is a guess', () => {
    const plan = scanToPlan(asScan(roomMesh([[0, 0], [4, 0], [4, 3], [0, 3]], 2.4, [], { ceiling: false, noise: 0.01 })));
    expect(roomsOf(plan)).toHaveLength(1);
    expect(plan.heightMeasured).toBe(false);
    expect(plan.warnings.join()).toMatch(/ceiling/i);
  });

  it('does not take a cupboard for a wall, and does not see a door behind it', () => {
    const plan = scanToPlan(asScan(addBox(roomMesh([[0, 0], [4, 0], [4, 3], [0, 3]], 2.6), [2, 0.31], [1.8, 2.1, 0.6])));
    expect(included(plan.walls)).toHaveLength(4);
    expect(included(plan.openings)).toHaveLength(0);
    expect(included(plan.items).map((i) => i.catalogItemId)).toEqual(['wardrobe']);
  });

  it('turns a Z-up scan in centimetres upright', () => {
    const mesh = addBox(roomMesh([[0, 0], [5, 0], [5, 4], [0, 4]], 2.6), [2, 2], [1.6, 0.75, 0.9]);
    for (const v of [mesh.positions, mesh.normals])
      for (let i = 0; i < v.length; i += 3) {
        const k = v === mesh.positions ? 100 : 1;
        v.set([v[i] * k, -v[i + 2] * k, v[i + 1] * k], i);
      }
    const result = orientScan(mesh, { yUpIsStandard: false });
    expect(result.up).toBe('z');
    expect(result.scale).toBe(0.01);
    const plan = scanToPlan(asScan(mesh));
    expect(plan.height).toBeCloseTo(2.6, 1);
    expect(roomsOf(plan)[0].areaSqm).toBeCloseTo(5.2 * 4.2, 0);
  });
});
