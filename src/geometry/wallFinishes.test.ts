import { describe, expect, it } from 'vitest';
import type { Floor, Room, Wall } from '../types/model';
import { detectRooms } from './rooms';
import { faceAt, facesOfRoom, finishOf, paintFace, wallFaces } from './wallFinishes';

const wall = (id: string, x1: number, y1: number, x2: number, y2: number): Wall => ({ id, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.1, height: 2.7 });

/** 8 x 4 m, a spine at x = 4 and a partition on its right side at y = `split`. */
function floor(split: number | null, spine: Partial<Wall> = {}): Pick<Floor, 'walls' | 'rooms'> {
  const walls = [
    wall('n', 0, 0, 8, 0), wall('e', 8, 0, 8, 4), wall('s', 8, 4, 0, 4), wall('w', 0, 4, 0, 0),
    { ...wall('spine', 4, 0, 4, 4), ...spine },
    ...(split === null ? [] : [wall('part', 4, split, 8, split)]),
  ];
  const rooms = detectRooms(walls).map((d, i): Room => ({ id: `r${i}`, name: '', auto: true, floorMaterialId: '', ceilingMaterialId: '', ...d }));
  return { walls, rooms };
}
const spineOf = (f: Pick<Floor, 'walls'>) => f.walls.find((w) => w.id === 'spine')!;
const colours = (f: Pick<Floor, 'walls' | 'rooms'>) => wallFaces(f, spineOf(f)).map((x) => finishOf(spineOf(f), x));

describe('wall finishes', () => {
  it('gives every room its own stretch', () => {
    const f = floor(3);
    const faces = wallFaces(f, spineOf(f)); // x = 4 running down: left is towards -x
    expect(faces.map((x) => x.side)).toEqual(['left', 'right', 'right']);
    expect(new Set(faces.map((x) => x.room?.id)).size).toBe(3);
    expect(faceAt(faces, 'right', 3.5)).toBe(faces.find((x) => x.side === 'right' && x.from > 2));
    expect(wallFaces(f, f.walls[0]).filter((x) => !x.room)).toHaveLength(1); // outside stays one piece
    for (const r of f.rooms) expect(facesOfRoom(f, r)).toHaveLength(4);
  });

  it('paints one stretch and leaves the rest', () => {
    const f = floor(3, { rightMaterialId: 'old' });
    const small = faceAt(wallFaces(f, spineOf(f)), 'right', 3.5)!;
    const painted = floor(3, { ...spineOf(f), ...paintFace(spineOf(f), small, 'blue') });
    expect(colours(painted)).toEqual([undefined, 'old', 'blue']);
    const again = floor(3, { ...spineOf(painted), ...paintFace(spineOf(painted), small, 'red') });
    expect(spineOf(again).stretches).toHaveLength(1);
    expect(colours(again)).toEqual([undefined, 'old', 'red']);
  });

  it('survives partitions coming, moving and going', () => {
    const f = floor(3);
    const [, big, small] = wallFaces(f, spineOf(f));
    let spine = { ...spineOf(f), ...paintFace(spineOf(f), big, 'green') };
    spine = { ...spine, ...paintFace(spine, small, 'blue') };
    expect(colours(floor(2.8, spine))).toEqual([undefined, 'green', 'blue']);
    expect(colours(floor(null, spine))).toEqual([undefined, 'green']);
    const whole = { ...spineOf(f), ...paintFace(spineOf(f), wallFaces(floor(null), spineOf(f))[1], 'pink') };
    expect(whole).toMatchObject({ rightMaterialId: 'pink', stretches: undefined });
    expect(colours(floor(1, whole))).toEqual([undefined, 'pink', 'pink']);
  });
});
