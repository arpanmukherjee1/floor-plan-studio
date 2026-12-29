import { describe, expect, it } from 'vitest';
import type { PlacedItem, Transform } from '../types/model';
import { carried, ridersOf } from './placement';

const at = (x: number, z: number, rotationY = 0): Transform => ({ position: { x, y: 0, z }, rotationY, scale: { x: 1, y: 1, z: 1 } });
const item = (id: string, catalogItemId: string, transform: Transform): PlacedItem => ({ id, source: { kind: 'catalog', catalogItemId }, transform });

describe('things standing on furniture', () => {
  const table = item('table', 'dining.table', at(2, 2));
  const vase = item('vase', 'vase', at(2.5, 2.1));
  const items = [table, vase, item('far', 'vase', at(6, 6)), item('chair', 'dining.chair', at(2.4, 2))];

  it('finds what stands on a table', () => {
    expect(ridersOf(table, items, [])).toEqual([vase]);
    expect(ridersOf(items[3], items, [])).toEqual([]);
  });

  it('carries it through a move and a turn', () => {
    const to = carried(vase.transform, table.transform, at(4, 1, Math.PI / 2));
    expect(to.position.x).toBeCloseTo(3.9);
    expect(to.position.z).toBeCloseTo(1.5);
    expect(to.rotationY).toBeCloseTo(Math.PI / 2);
  });
});
