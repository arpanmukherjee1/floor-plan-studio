import { describe, expect, it } from 'vitest';
import type { Room, Wall } from '../types/model';
import { reconcileRooms } from './reconcileRooms';
import { detectRooms } from './rooms';

const wall = (x1: number, y1: number, x2: number, y2: number): Wall => ({ id: `${x1},${y1},${x2},${y2}`, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.1, height: 2.7 });
const box = [wall(0, 0, 8, 0), wall(8, 0, 8, 4), wall(8, 4, 0, 4), wall(0, 4, 0, 0)];
const living = (): Room[] => reconcileRooms([], detectRooms(box)).map((r) => ({ ...r, name: 'Living', floorMaterialId: 'mat.tile.slate' }));

describe('reconcileRooms', () => {
  it('numbers new rooms and keeps an edited one while its walls move', () => {
    expect(reconcileRooms([], detectRooms(box))[0]).toMatchObject({ name: 'Room 1', auto: true });
    const wider = [wall(0, 0, 9, 0), wall(9, 0, 9, 4), wall(9, 4, 0, 4), wall(0, 4, 0, 0)];
    const before = living();
    expect(reconcileRooms(before, detectRooms(wider))).toMatchObject([{ id: before[0].id, name: 'Living', areaSqm: 36 }]);
  });

  it('hands finishes to both halves of a split room and the name to the larger', () => {
    const before = living();
    const halves = reconcileRooms(before, detectRooms([...box, wall(5, 0, 5, 4)]));
    expect(halves.map((r) => r.floorMaterialId)).toEqual(['mat.tile.slate', 'mat.tile.slate']);
    expect(halves.find((r) => r.name === 'Living')).toMatchObject({ id: before[0].id, areaSqm: 20 });
    expect(halves.find((r) => r.name !== 'Living')?.name).toBe('Room 2');
    // taking the wall out again gives the room back
    expect(reconcileRooms(halves, detectRooms(box))).toMatchObject([{ id: before[0].id, name: 'Living' }]);
  });
});
