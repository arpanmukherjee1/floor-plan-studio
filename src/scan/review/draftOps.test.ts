import { describe, expect, it } from 'vitest';
import { dist } from '../../geometry/vec';
import { scanToPlan } from '../scanToPlan';
import { asScan, roomMesh } from '../testing/boxRoomMesh';
import { northOnPlan } from './createPlan';
import { roomName } from './writeDraft';
import { addOpening, dragOpening, draftRooms, moveWall, patchWall, rescale, roomDimensions } from './draftOps';

const draft = scanToPlan(asScan(roomMesh([[0, 0], [4, 0], [4, 3], [0, 3]], 2.6, [{ edge: 0, from: 1, to: 1.9, bottom: 0, top: 2.1 }])));
const east = draft.walls.find((w) => Math.min(w.start.x, w.end.x) > 3)!;

describe('review edits', () => {
  it('measures rooms from wall to wall, not between centrelines', () => {
    const [room] = draftRooms(draft);
    expect(room.area).toBeCloseTo(12, 1);
    expect(roomDimensions(room).map((d) => d.length).sort()).toEqual([expect.closeTo(3, 2), expect.closeTo(4, 2)]);
  });

  it('keeps the room closed when a wall is moved', () => {
    const outwards = east.end.y > east.start.y ? -0.5 : 0.5; // perp points left of start -> end
    const moved = moveWall(draft, east.id, outwards);
    const [room] = draftRooms(moved);
    expect(room.area).toBeCloseTo(13.5, 1);
    // the door stays where it was in the room
    const at = (d: typeof draft) => {
      const o = d.openings[0];
      const w = d.walls.find((x) => x.id === o.wallId)!;
      const t = o.offset / dist(w.start, w.end);
      return w.start.x + (w.end.x - w.start.x) * t;
    };
    expect(at(moved)).toBeCloseTo(at(draft), 2);
  });

  it('scales everything from one real measurement', () => {
    const big = rescale(draft, 1.1);
    expect(draftRooms(big)[0].area).toBeGreaterThan(12 * 1.1 * 1.1 - 0.3);
    expect(big.height).toBeCloseTo(2.86, 1);
    expect(big.placement.scale).toBeCloseTo(1.1);
  });

  it('adds openings and slides them onto another wall', () => {
    const { draft: more, id } = addOpening(draft, east.id, 'window');
    expect(more.openings).toHaveLength(draft.openings.length + 1);
    const south = draft.walls.find((w) => Math.min(w.start.y, w.end.y) > 2.5)!;
    const slid = dragOpening(more, id, { x: 2, y: 3.1 }).openings.find((o) => o.id === id)!;
    expect(slid.wallId).toBe(south.id);
  });

  it('opens the room when a wall is left out', () => {
    expect(draftRooms(patchWall(draft, east.id, { include: false }))).toHaveLength(0);
  });
});

describe('plan details', () => {
  it('names rooms after their furniture', () => {
    expect(roomName(['wardrobe', 'bed.double'])).toBe('Bedroom');
    expect(roomName(['plant'])).toBe('Room');
  });
  it('turns compass north with the plan', () => {
    expect(northOnPlan([0, -1], 0)).toBe(0);
    expect(northOnPlan([0, -1], Math.PI / 2)).toBe(90);
  });
});
