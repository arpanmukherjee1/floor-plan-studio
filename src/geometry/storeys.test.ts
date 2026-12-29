import { describe, expect, it } from 'vitest';
import { createShowHome } from '../sample/showHome';
import { outerShell } from './outerShell';
import { reconcileRooms } from './reconcileRooms';
import { detectRooms } from './rooms';
import { wellsOf } from './stairwell';

const home = () => createShowHome().building.floors[0];

describe('a storey on top', () => {
  it('starts with the outer walls and windows of the one below', () => {
    const below = home();
    below.walls[0].rightMaterialId = 'mat.brick.red'; // facade of the north wall
    below.walls[0].leftMaterialId = 'mat.paint.navy'; // living side
    const { walls, openings } = outerShell(below, 2.4);
    expect(walls).toHaveLength(4);
    expect(walls.every((w) => w.height === 2.4 && !below.walls.some((o) => o.id === w.id))).toBe(true);
    expect(walls.map((w) => w.rightMaterialId ?? w.leftMaterialId)).toEqual(['mat.brick.red', undefined, undefined, undefined]);
    expect(openings).toHaveLength(6);
    expect(openings.every((o) => o.kind === 'window' && walls.some((w) => w.id === o.hostWallId))).toBe(true);
  });

  it('gets a hole over stairs that reach it', () => {
    const lower = home();
    const upper = { ...home(), ...outerShell(lower), index: 1, elevation: 2.9, items: [] };
    upper.rooms = reconcileRooms([], detectRooms(upper.walls));
    const building = { id: 'b', floors: [lower, upper] };
    expect(wellsOf(building, lower).ceiling).toEqual([]);
    const stairs = (rise: number) => ({ id: 's', source: { kind: 'catalog' as const, catalogItemId: 'stairs' }, params: { rise }, transform: { position: { x: 5, y: 0, z: 6 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } } });
    lower.items = [stairs(0.6)];
    expect(wellsOf(building, lower).ceiling).toEqual([]);
    lower.items = [stairs(2.9)];
    const { ceiling } = wellsOf(building, lower);
    expect(ceiling).toHaveLength(1);
    expect(wellsOf(building, upper)).toEqual({ floor: ceiling, ceiling: [] });
    expect(Math.min(...ceiling[0].map((p) => p.y))).toBeCloseTo(6 - 1.2 - 0.02); // open over the top step
  });
});
