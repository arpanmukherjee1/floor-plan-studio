import { describe, expect, it } from 'vitest';
import { createShowHome } from '../../sample/showHome';
import { inView, stillCovered, type Viewpoint } from './inView';
import { openSky } from './openSky';
import { checkpoint } from './checkpoint';

const { building } = createShowHome();
const sky = openSky(building);

describe('openSky', () => {
  it('finds the glazed openings in outside walls only', () => {
    // six windows and the sliding door; not the front door, not the doors between rooms
    expect(sky.portals).toHaveLength(7);
    const sliding = sky.portals[0];
    expect(sliding).toMatchObject({ width: 3, height: 2.35 });
    expect(sliding.center[0]).toBeCloseTo(2.4);
    expect(sliding.center[2]).toBeCloseTo(0);
    expect(sky.rooms).toHaveLength(4);
  });
  it('is empty for an empty plan', () => {
    expect(openSky({ floors: [{ ...building.floors[0], walls: [], rooms: [], openings: [] }] })).toEqual({ portals: [], rooms: [] });
  });
});

describe('inView', () => {
  const NORTH = -Math.PI / 2; // towards negative z, the garden
  const from = (x: number, z: number, heading: number): Viewpoint => ({ position: [x, 1.6, z], heading, half: 0.7, steep: false });

  it('keeps what a window shows and drops what walls hide', () => {
    const seen = inView(from(2.4, 4, NORTH), sky);
    expect(seen(2.4, -8, 0.1)).toBe(true); // straight through the sliding door
    expect(seen(-3, -2, 0.1)).toBe(false); // behind solid wall
    expect(seen(2.4, 30, 1)).toBe(false); // behind the camera
  });
  it('only looks at direction outdoors', () => {
    const seen = inView(from(6, -10, -NORTH), sky);
    expect(seen(3, 0, 0.1)).toBe(true);
    expect(seen(6, -20, 0.1)).toBe(false);
    expect(inView({ ...from(6, -10, -NORTH), steep: true }, sky)(6, -20, 0.1)).toBe(true);
  });
  it('allows small camera moves before collecting again', () => {
    const v = from(2.4, 4, NORTH);
    expect(stillCovered(v, from(2.6, 4.1, NORTH + 0.1))).toBe(true);
    expect(stillCovered(v, from(2.4, 4, NORTH + 0.5))).toBe(false);
    expect(stillCovered(v, from(4, 4, NORTH))).toBe(false);
  });
});

describe('checkpoint', () => {
  it('halves the goal down to one sample', () => {
    expect([0, 1, 2, 3, 5, 6, 47, 48, 95].map((n) => checkpoint(n, 96))).toEqual([0, 0, 1.5, 3, 3, 6, 24, 48, 48]);
  });
});
