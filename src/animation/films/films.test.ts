import { describe, expect, it } from 'vitest';
import { wallCollisionSegments } from '../../geometry/collision';
import { pointInPolygon } from '../../geometry/roomFaces';
import { createShowHome } from '../../sample/showHome';
import type { ProjectDoc } from '../../state/projectStore';
import type { FilmShot } from '../../types/model';
import { captionAt } from './filmStore';
import { filmLength, flight, glide, shotAt } from './path';
import { clearance, isClear, roomView, route } from './plan';
import { missingFor, readyMade, type ReadyMadeId } from './readyMade';
import { arrival, findRoom, frontDoor, looksInside, massOf } from './shots';
import { buildStages, roofProgress, staggered, stageProgress } from './stages';
import { be } from './video/bytes';
import { mp4 } from './video/mp4';
import { webm } from './video/webm';

const home = createShowHome();
const doc = { ...home, viewpoints: [], films: [] } as unknown as ProjectDoc;
const floor = doc.building.floors[0];
const shot = (camera: FilmShot['camera'], more: Partial<FilmShot> = {}): FilmShot => ({ id: 's', duration: 4, fov: 50, camera, ...more });

describe('flight', () => {
  it('starts and stops softly', () => {
    expect([glide(0), glide(0.5), glide(1)]).toEqual([0, 0.5, 1]);
    expect(glide(0.05)).toBeLessThan(0.02);
    for (let u = 0; u < 1; u += 0.01) expect(glide(u + 0.01)).toBeGreaterThan(glide(u));
  });
  it('passes through its points at an even speed', () => {
    const f = flight(shot([{ position: [-20, 2, -20], target: [0, 1, 0] }, { position: [-19, 2, -20], target: [0, 1, 0] }, { position: [-10, 2, -20], target: [0, 1, 0] }]), doc.building);
    expect(f(0).position).toEqual([-20, 2, -20]);
    f(1).position.forEach((v, i) => expect(v).toBeCloseTo([-10, 2, -20][i]));
    const speeds = [0.4, 0.5, 0.6].map((u) => f(u + 0.01).position[0] - f(u).position[0]);
    expect(Math.max(...speeds) / Math.min(...speeds)).toBeLessThan(1.25);
  });
  it('stays above ground and out of walls', () => {
    const { position } = flight(shot([{ position: [7.6, -3, 1.5], target: [0, 1, 0] }]), doc.building)(0);
    expect(position[1]).toBeGreaterThan(0.2);
    expect(clearance({ x: position[0], y: position[2] }, wallCollisionSegments(floor.walls, floor.openings))).toBeGreaterThan(0.2);
  });
  it('finds the shot at a time', () => {
    const film = { shots: [shot([]), shot([])] };
    expect(filmLength(film)).toBe(8);
    expect(shotAt(film, 5)).toEqual({ index: 1, u: 0.25, start: 4 });
    expect(shotAt(film, 99)).toMatchObject({ index: 1, u: 1 });
  });
});

describe('plan', () => {
  it('goes from room to room through the doors', () => {
    const segs = wallCollisionSegments(floor.walls, floor.openings);
    const path = route(floor, { x: 10, y: 6.8 }, { x: 9, y: 2 })!; // study to bedroom
    expect(path.length).toBeGreaterThan(3);
    path.slice(1).forEach((p, i) => expect(isClear(path[i], p, segs)).toBe(true));
    expect(route({ ...floor, openings: [] }, { x: 10, y: 6.8 }, { x: 9, y: 2 })).toBeNull();
  });
  it('looks at every room from inside it', () => {
    for (const room of floor.rooms) {
      const v = roomView(floor, room, doc);
      expect(pointInPolygon(v.from, room.boundary)).toBe(true);
      expect(pointInPolygon(v.to, room.boundary)).toBe(true);
      expect(isClear(v.from, v.to, wallCollisionSegments(floor.walls, []))).toBe(true);
      expect(Math.hypot(v.from.x - v.look.x, v.from.y - v.look.y)).toBeGreaterThan(0.7);
    }
  });
  it('comes in through the front door, not the garden door', () => {
    expect(frontDoor(doc)!.out.y).toBeCloseTo(1); // south
    expect(arrival(doc)!.room!.name).toBe('Living & kitchen');
    expect(findRoom(doc, 'kitchen')!.room.name).toBe('Living & kitchen');
  });
});

describe('construction', () => {
  const stages = buildStages(doc);
  it('has only stages the project has, end to end', () => {
    expect(stages.map((s) => s.key)).toEqual(['footings', 'slab', 'walls', 'openings', 'roof', 'services', 'furniture', 'garden']);
    expect(stages[0].from).toBe(0);
    expect(stages.at(-1)!.to).toBeCloseTo(1);
    stages.slice(1).forEach((s, i) => expect(s.from).toBe(stages[i].to));
  });
  it('finishes each stage, thing by thing', () => {
    const walls = stages.find((s) => s.key === 'walls')!;
    expect(stageProgress(stages, walls.from, 'walls', 0)).toBe(0);
    expect(stageProgress(stages, walls.to, 'walls', 0)).toBe(1);
    expect(staggered(1, 9, 10)).toBe(1);
    expect(staggered(0.5, 0, 10)).toBe(1);
    expect(staggered(0.5, 9, 10)).toBe(0);
  });
  it('takes the roof off to furnish, and puts it back', () => {
    const at = (key: string) => stages.find((s) => s.key === key)!;
    const inside = at('furniture');
    expect([at('roof').from, at('roof').to, (inside.from + inside.to) / 2, inside.to, 1].map((b) => roofProgress(stages, b))).toEqual([0, 1, 0, 1, 1]);
  });
  it('builds storey by storey', () => {
    const two = { ...doc, building: { ...doc.building, floors: [floor, { ...floor, id: 'up', name: 'Upstairs', elevation: 3 }] } };
    expect(buildStages(two).map((s) => `${s.key}${s.storey}`).slice(0, 7)).toEqual(['footings-1', 'slab0', 'walls0', 'openings0', 'slab1', 'walls1', 'openings1']);
  });
});

describe('ready-made films', () => {
  it.each(['flythrough', 'building', 'daynight'] as ReadyMadeId[])('%s has shots with cameras outside the walls', (id) => {
    const film = readyMade(id, doc);
    const segs = wallCollisionSegments(floor.walls, floor.openings);
    expect(film.shots.length).toBeGreaterThan(2);
    for (const s of film.shots) {
      const f = flight(s, doc.building);
      for (let u = 0; u <= 1; u += 0.05) {
        const [x, y, z] = f(u).position;
        expect(y).toBeGreaterThan(0.29);
        if (y < 2.7) expect(clearance({ x, y: z }, segs)).toBeGreaterThan(0.15);
      }
    }
  });
  it('builds without a gap', () => {
    const shots = readyMade('building', doc).shots.filter((s) => s.build);
    shots.slice(1).forEach((s, i) => expect(s.build![0]).toBe(shots[i].build![1]));
  });
  it('says what is missing', () => {
    const bare = { ...doc, building: { ...doc.building, floors: [{ ...floor, services: undefined }] } };
    expect(missingFor('services', bare)).toMatch(/wiring/);
    expect(missingFor('services', doc)).toBeNull();
    const wired = { ...doc, building: { ...doc.building, floors: [{ ...floor, services: { circuits: [], runs: [], points: [{ id: 'p', system: 'power' as const, kind: 'socket', position: { x: 1, y: 0.3, z: 1 }, rotationY: 0 }] } }] } };
    expect(missingFor('services', wired)).toBeNull();
    const film = readyMade('services', wired);
    expect(film.shots[0].systems).toEqual(['power']);
    expect(film.shots.every(looksInside)).toBe(true);
    expect(massOf(doc).height).toBeGreaterThan(2.7);
  });
  it('fades captions, but not between shots that share one', () => {
    const film = { id: 'f', name: 'F', shots: [shot([], { caption: 'A' }), shot([], { caption: 'A' })] };
    expect(captionAt(film, 0)!.opacity).toBe(0);
    expect(captionAt(film, 3.9)!.opacity).toBe(1);
    expect(captionAt(film, 4.1)!.opacity).toBe(1);
  });
});

describe('video files', () => {
  const track = { width: 640, height: 360, fps: 30, samples: [0, 1, 2].map((i) => ({ data: new Uint8Array([i, i, i]), key: i === 0 })) };
  it('writes numbers big-endian', () => expect(be(0x01020304, 4)).toEqual([1, 2, 3, 4]));
  it('points the MP4 index at the first frame', async () => {
    const bytes = new Uint8Array(await mp4(track, new Uint8Array([1, 2])).arrayBuffer());
    const find = (s: string) => Array.from(bytes, (b) => String.fromCharCode(b)).join('').indexOf(s);
    const stco = find('stco');
    const offset = new DataView(bytes.buffer).getUint32(stco + 12);
    expect(offset).toBe(find('mdat') + 4);
    expect([...bytes.slice(offset)]).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2]);
  });
  it('starts a WebM with its header', async () => {
    const bytes = new Uint8Array(await webm(track, 'V_VP9').arrayBuffer());
    expect([...bytes.slice(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
  });
});
