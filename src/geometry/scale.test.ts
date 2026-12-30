import { describe, expect, it } from 'vitest';
import type { Floor, Room, StructuralMember, Wall } from '../types/model';
import { columnSegments } from './collision';
import { ceilingAt, roomHeight } from './roomHeight';
import { standingHeight, stepsOf } from './steps';

const wall = (id: string, x0: number, y0: number, x1: number, y1: number, height: number): Wall => ({ id, start: { x: x0, y: y0 }, end: { x: x1, y: y1 }, thickness: 0.2, height });
const room = (x0: number, y0: number, x1: number, y1: number): Room =>
  ({ id: `${x0}`, name: 'r', boundary: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], floorMaterialId: '', ceilingMaterialId: '', areaSqm: 0, auto: true }) as Room;

describe('room height', () => {
  // a 3 m office in the corner of a 10 m hall: two of its walls are the hall's
  const office = room(0, 0, 6, 4);
  const hall: Pick<Floor, 'height' | 'walls' | 'rooms'> = {
    height: 10,
    rooms: [office],
    walls: [wall('n', 0, 0, 30, 0, 10), wall('w', 0, 0, 0, 20, 10), wall('a', 6, 0, 6, 4, 3), wall('b', 0, 4, 6, 4, 3), wall('e', 30, 0, 30, 20, 10), wall('s', 0, 20, 30, 20, 10)],
  };
  it('lowers a box inside a hall to its own walls', () => {
    expect(roomHeight(office, hall)).toBe(3);
    expect(ceilingAt(hall, { x: 2, y: 2 })).toBe(3);
    expect(ceilingAt(hall, { x: 20, y: 10 })).toBe(10);
  });
  it('raises a hall that stands beside a house', () => {
    const r = room(0, 0, 30, 20);
    expect(roomHeight(r, { height: 2.7, walls: [wall('n', 0, 0, 30, 0, 8), wall('e', 30, 0, 30, 20, 8), wall('s', 30, 20, 0, 20, 8), wall('w', 0, 20, 0, 0, 8)] })).toBe(8);
  });
  it('ignores half-height partitions and ordinary houses', () => {
    const r = room(0, 0, 4, 4);
    const w = (h: number) => [wall('n', 0, 0, 4, 0, 2.7), wall('e', 4, 0, 4, 4, 2.7), wall('s', 4, 4, 0, 4, h), wall('w', 0, 4, 0, 0, 2.7)];
    expect(roomHeight(r, { height: 2.7, walls: w(1.1) })).toBe(2.7);
    expect(roomHeight(r, { height: 2.7, walls: w(2.4) })).toBe(2.7);
  });
});

describe('terraces', () => {
  const row = (i: number): StructuralMember => ({ id: `${i}`, kind: 'step', from: { x: 0, y: 0.2 + i * 0.4, z: i * 0.8 }, to: { x: 10, y: 0.2 + i * 0.4, z: i * 0.8 }, section: { shape: 'rect', w: 0.8, d: 0.4 }, materialId: '' });
  const steps = stepsOf([row(0), row(1), row(2), row(3)]);
  it('are climbed row by row', () => {
    let h = 0;
    for (let i = 0; i < 4; i++) expect((h = standingHeight(steps, { x: 5, y: i * 0.8 }, h))).toBeCloseTo(0.4 + i * 0.4);
  });
  it('cannot be jumped onto from behind, and end at their sides', () => {
    expect(standingHeight(steps, { x: 5, y: 2.4 }, 0)).toBe(0);
    expect(standingHeight(steps, { x: 11, y: 0 }, 0)).toBe(0);
  });
});

it('columns stand in the way, beams do not', () => {
  const m = (kind: StructuralMember['kind'], y: number): StructuralMember => ({ id: kind, kind, from: { x: 1, y, z: 1 }, to: { x: 1, y: y + 3, z: 1 }, section: { shape: 'I', w: 0.2, d: 0.4 }, materialId: '' });
  expect(columnSegments([m('column', 0), m('beam', 0), { ...m('column', 4) }])).toHaveLength(1);
});
