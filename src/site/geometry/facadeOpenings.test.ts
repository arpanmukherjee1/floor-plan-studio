import { describe, expect, it } from 'vitest';
import { createShowHome } from '../../sample/showHome';
import { floorOutlines } from './buildingOutline';
import { facadeOpenings } from './facadeOpenings';
import { laneMarks } from './paving';
import { area, boundsOf, pointInPolygon, rect } from './polygon';

describe('facade openings', () => {
  const [floor] = createShowHome().building.floors;
  const outlines = floorOutlines(floor);
  const found = facadeOpenings(floor, outlines);

  it('lists outside openings only', () => {
    expect(found).toHaveLength(8); // the show home has three more doors inside
  });
  it('places them on the outer face, looking away from the house', () => {
    for (const o of found) {
      expect(pointInPolygon({ x: o.at.x + o.out.x * 0.1, y: o.at.y + o.out.y * 0.1 }, outlines[0])).toBe(false);
      expect(pointInPolygon({ x: o.at.x - o.out.x * 0.1, y: o.at.y - o.out.y * 0.1 }, outlines[0])).toBe(true);
    }
  });
});

describe('lane marks', () => {
  it('dash the middle of a street and leave drives alone', () => {
    const marks = laneMarks(rect(-50, 10, 50, 16));
    expect(marks.length).toBeGreaterThan(10);
    expect(area(marks[0])).toBeCloseTo(0.36);
    expect(boundsOf(marks.flat())).toMatchObject({ minY: 12.94, maxY: 13.06 });
    expect(laneMarks(rect(0, 0, 3.2, 14))).toEqual([]);
  });
});
