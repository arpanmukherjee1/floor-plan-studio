import { describe, expect, it } from 'vitest';
import { createSampleProject } from '../../sample/sampleProject';
import { lampsOf, nearestLamps } from './lampPlan';

const fixture = (id: string) => (id === 'floor.lamp' ? { pos: [0.5, 1.5, 0] as [number, number, number], color: '#fff', intensity: 5, distance: 6 } : null);

describe('lamps', () => {
  it('places the bulb with the item, following plan rotation', () => {
    const floor = createSampleProject().building.floors[0];
    const item = floor.items.find((i) => i.source.kind === 'catalog' && i.source.catalogItemId === 'floor.lamp')!;
    item.transform.rotationY = Math.PI / 2;
    const [lamp] = lampsOf([floor], fixture);
    expect(lamp.position[0]).toBeCloseTo(item.transform.position.x);
    expect(lamp.position[2]).toBeCloseTo(item.transform.position.z + 0.5);
  });

  it('keeps the nearest', () => {
    const at = (id: string, x: number) => ({ id, position: [x, 1, 0] as [number, number, number], color: '#fff', intensity: 1, distance: 5 });
    expect(nearestLamps([at('a', 9), at('b', 1), at('c', 4)], { x: 0, y: 1, z: 0 }, 2).map((l) => l.id)).toEqual(['b', 'c']);
  });
});
