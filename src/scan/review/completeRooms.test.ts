import { describe, expect, it } from 'vitest';
import type { Floor, PlacedItem } from '../../types/model';
import { completeRooms } from './completeRooms';

const item = (id: string, x: number, z: number, rotationY = 0): PlacedItem => ({
  id: `${id}@${x}`,
  source: { kind: 'catalog', catalogItemId: id },
  transform: { position: { x, y: 0, z }, rotationY, scale: { x: 1, y: 1, z: 1 } },
});
const wall = (id: string, x1: number, y1: number, x2: number, y2: number) => ({ id, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.2, height: 2.6 });
const room = { name: 'Living room', boundary: [{ x: 0, y: 0 }, { x: 7, y: 0 }, { x: 7, y: 5 }, { x: 0, y: 5 }] };

/** 7 x 5 m, window north, door south, sofa on the west wall. */
const floor = (items: PlacedItem[]): Pick<Floor, 'walls' | 'openings' | 'items' | 'height'> => ({
  height: 2.6,
  walls: [wall('n', 0, 0, 7, 0), wall('e', 7, 0, 7, 5), wall('s', 7, 5, 0, 5), wall('w', 0, 5, 0, 0)],
  openings: [
    { id: 'window', kind: 'window', hostWallId: 'n', offset: 2.5, width: 1.6, height: 1.2, sillHeight: 0.9 },
    { id: 'door', kind: 'door', hostWallId: 's', offset: 6, width: 0.9, height: 2.1, sillHeight: 0 }, // at x = 1
  ],
  items,
});
const ids = (list: { source: PlacedItem['source'] }[]) => list.map((i) => (i.source.kind === 'catalog' ? i.source.catalogItemId : ''));

describe('finishing a scanned room', () => {
  const sofa = item('sofa.3seat', 0.55, 2.5, -Math.PI / 2); // faces +x
  const table = item('dining.table', 5.2, 2.5);

  it('adds light, soft things and chairs that face the table', () => {
    const added = completeRooms(floor([sofa, item('coffee.table', 1.8, 2.5, -Math.PI / 2), table]), [room]);
    expect(ids(added)).toEqual(expect.arrayContaining(['rug', 'curtains', 'art.ridges', 'pendant.linear', 'floor.lamp', 'dining.chair']));
    const chairs = added.filter((i) => ids([i])[0] === 'dining.chair');
    expect(chairs).toHaveLength(4);
    for (const c of chairs) {
      const towards = Math.cos(c.transform.rotationY); // front along +y of the plan
      expect(Math.sign(towards)).toBe(Math.sign(table.transform.position.z - c.transform.position.z));
    }
    const curtains = added.find((i) => ids([i])[0] === 'curtains')!;
    expect(curtains.transform.position).toMatchObject({ x: 2.5, z: expect.closeTo(0.215, 3) });
  });

  it('leaves alone what is already there', () => {
    const added = ids(completeRooms(floor([sofa, table, item('dining.chair', 5, 3.3), item('floor.lamp', 6, 4), item('rug', 3, 3), item('art.print', 0.1, 1)]), [room]));
    for (const id of ['dining.chair', 'floor.lamp', 'pendant.linear', 'downlight', 'rug', 'art.ridges']) expect(added).not.toContain(id);
  });

  it('gives an empty room ceiling spots only', () => {
    expect(new Set(ids(completeRooms(floor([]), [{ ...room, name: 'Bathroom' }])))).toEqual(new Set(['downlight']));
  });
});
