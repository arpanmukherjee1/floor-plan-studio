import { describe, expect, it } from 'vitest';
import { detectRooms } from '../../geometry/rooms';
import { createSampleProject } from '../../sample/sampleProject';
import type { Floor } from '../../types/model';
import { buildRoomMap, placeProbes, roomAt } from './roomMap';

function sampleFloor(): Floor {
  const floor = createSampleProject().building.floors[0];
  floor.rooms = detectRooms(floor.walls).map((r, i) => ({
    id: String(i), name: '', boundary: r.boundary, areaSqm: r.areaSqm, auto: true, floorMaterialId: '', ceilingMaterialId: '',
  }));
  return floor;
}

describe('room map', () => {
  const floor = sampleFloor();
  const map = buildRoomMap(floor)!;

  it('tells rooms and outdoors apart', () => {
    const living = roomAt(map, { x: 2, y: 3 });
    const bed = roomAt(map, { x: 6.5, y: 3 });
    expect(living).toBeGreaterThan(0);
    expect(bed).toBeGreaterThan(0);
    expect(living).not.toBe(bed);
    expect(roomAt(map, { x: -0.2, y: 3 })).toBe(0);
    expect(roomAt(map, { x: 50, y: 3 })).toBe(0);
  });

  it('is open to the next room only near the door', () => {
    const openness = (x: number, y: number) => {
      const i = Math.floor(((x - map.min.x) / map.size.x) * map.width);
      const j = Math.floor(((y - map.min.y) / map.size.y) * map.height);
      return map.data[(j * map.width + i) * 2 + 1];
    };
    expect(openness(5, 4.5)).toBeGreaterThan(240);
    expect(openness(4.9, 1)).toBe(0);
  });

  it('keeps every probe clear of the walls and gives each room some', () => {
    const probes = placeProbes(map, floor);
    expect(new Set(probes.rooms)).toEqual(new Set([1, 2]));
    probes.positions.forEach((p) => {
      expect(Math.abs(p.x - 5)).toBeGreaterThanOrEqual(0.2);
      expect(p.x).toBeGreaterThan(0.25);
      expect(p.x).toBeLessThan(7.75);
    });
  });

  it('is absent without rooms', () => {
    expect(buildRoomMap({ ...floor, rooms: [] })).toBeNull();
  });
});
