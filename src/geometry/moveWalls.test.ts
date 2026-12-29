import { describe, expect, it } from 'vitest';
import { createShowHome } from '../sample/showHome';
import { moveCorner, moveWall } from './moveWalls';
import { openingCenter } from './openings';

const home = () => createShowHome().building.floors[0];
const [NORTH, , SOUTH, WEST, SPINE, BED_BATH] = [0, 1, 2, 3, 4, 5];

describe('moving walls', () => {
  it('takes along partitions that end on the wall and slides on the walls it ends on', () => {
    const f = home();
    const { walls } = moveWall(f, f.walls[SPINE].id, { x: -0.61, y: 3 });
    expect(walls[SPINE].start).toEqual({ x: 7, y: 0 });
    expect(walls[SPINE].end).toEqual({ x: 7, y: 8 });
    expect(walls[BED_BATH].start).toEqual({ x: 7, y: 4.2 });
    expect(walls[NORTH]).toBe(f.walls[NORTH]);
  });

  it('keeps doors and windows in place when a wall grows at its start', () => {
    const f = home();
    const at = (plan: Pick<typeof f, 'walls' | 'openings'>) => {
      const o = plan.openings.find((x) => x.hostWallId === f.walls[WEST].id)!;
      return openingCenter(plan.walls[WEST], o.offset);
    };
    const next = moveWall(f, f.walls[SOUTH].id, { x: 0, y: 1 }); // the west wall starts at the south corner
    expect(next.walls[WEST].start).toEqual({ x: 0, y: 9 });
    expect(at(next).y).toBeCloseTo(at(f).y);
    expect(at(moveCorner(f, { x: 0, y: 8 }, { x: 0, y: 10 })).y).toBeCloseTo(at(f).y);
  });
});
