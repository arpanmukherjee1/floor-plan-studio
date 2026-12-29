import { describe, expect, it } from 'vitest';
import { createSampleProject } from '../../sample/sampleProject';
import { planBounds, walkStart } from './viewpoints';

describe('viewpoints', () => {
  const floor = createSampleProject().building.floors[0];

  it('frames the walls, and copes with an empty plan', () => {
    expect(planBounds([floor])).toEqual({ cx: 4, cz: 3, size: 8 });
    expect(planBounds([])).toEqual({ cx: 0, cz: 0, size: 6 });
  });

  it('starts at the back, looking down the long side', () => {
    const v = walkStart(floor);
    expect(v.look).toEqual([1, 0]);
    expect(v.start[0]).toBeCloseTo(0.7);
    expect(walkStart(undefined).start).toEqual([0, 0]);
  });
});
