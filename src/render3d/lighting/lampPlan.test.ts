import { describe, expect, it } from 'vitest';
import { getCatalogItem } from '../../catalog/registry';
import { TEMPLATES, objectFromTemplate } from '../../objects/templates';
import { createSampleProject } from '../../sample/sampleProject';
import { lampsOf, nearestLamps } from './lampPlan';

describe('lamps', () => {
  it('places the bulb with the item, following plan rotation', () => {
    const floor = createSampleProject().building.floors[0];
    const item = floor.items.find((i) => i.source.kind === 'catalog' && i.source.catalogItemId === 'floor.lamp')!;
    if (item.source.kind === 'catalog') item.source.catalogItemId = 'floor.lamp.arc';
    item.transform.rotationY = Math.PI / 2;
    const [lamp] = lampsOf([{ ...floor, items: [item] }]);
    expect(lamp.position[0]).toBeCloseTo(item.transform.position.x);
    expect(lamp.position[2]).toBeCloseTo(item.transform.position.z + getCatalogItem('floor.lamp.arc')!.fixture!.pos[0]);
  });

  it('gives custom objects with glowing parts a light, per placed item', () => {
    const { object, materials } = objectFromTemplate(TEMPLATES.find((t) => t.id === 'lamp')!);
    const floor = createSampleProject().building.floors[0];
    const item = { ...floor.items[0], materialOverrides: undefined, source: { kind: 'custom' as const, customObjectId: object.id } };
    const [lamp] = lampsOf([{ ...floor, items: [item] }], [object], materials);
    expect(lamp.intensity).toBeGreaterThan(2);
    expect(lamp.intensity).toBeLessThan(10);
    expect(lamp.position[1] - floor.elevation).toBeGreaterThan(0.3);
    // the same lamp with its glowing parts painted over is off
    const off = { ...item, materialOverrides: Object.fromEntries(object.parts.map((p) => [p.id, 'mat.metal.black'])) };
    expect(lampsOf([{ ...floor, items: [off] }], [object], materials)).toEqual([]);
  });

  it('keeps the nearest', () => {
    const at = (id: string, x: number) => ({ id, position: [x, 1, 0] as [number, number, number], color: '#fff', intensity: 1, distance: 5 });
    expect(nearestLamps([at('a', 9), at('b', 1), at('c', 4)], { x: 0, y: 1, z: 0 }, 2).map((l) => l.id)).toEqual(['b', 'c']);
  });
});
