import { expect, it } from 'vitest';
import { itemElevation } from '../../catalog/placement';
import { mountLift } from '../../objects/bounds';
import { PRESETS } from '../../objects/model/partFactory';
import type { CustomObject, Floor, PlacedItem } from '../../types/model';
import { migrate } from './migrate';

const box = PRESETS.find((p) => p.id === 'box')!.make('m');
const object = (mount: CustomObject['mount']) => ({ id: `o-${mount}`, name: 'x', mount, parts: [box] }) as unknown as CustomObject;
const placed = (mount: string, y: number) =>
  ({ id: `${mount}${y}`, source: { kind: 'custom', customObjectId: `o-${mount}` }, transform: { position: { x: 0, y, z: 0 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } } }) as PlacedItem;

it('v2 custom objects raised by hand keep their height, forgotten ones move to where they hang', () => {
  const objects = [object('wall'), object('ceiling'), object('floor')];
  const items = [placed('wall', 1.4), placed('ceiling', 2), placed('floor', 0.3), placed('wall', 0)];
  const floor = { id: 'f', elevation: 0, height: 3.1, items };
  const p = migrate({ schemaVersion: 2, customObjects: objects, building: { floors: [floor] } });
  const f = p.building.floors[0] as Floor;
  const drawnAt = f.items.map((i, n) => itemElevation(i, f, p.customObjects) + mountLift([objects[0], objects[1], objects[2], objects[0]][n]));
  expect(drawnAt.slice(0, 3).map((v) => +v.toFixed(6))).toEqual([1.4, 2, 0.3]);
  expect(drawnAt[3]).toBeCloseTo(mountLift(objects[0]));
  expect(drawnAt[3]).toBeGreaterThan(1);
});

it('gives White Brick its clean scan, but leaves an edited one alone', () => {
  const brick = (textureSet: string) => ({ id: 'mat.brick.white', name: 'White Brick', kind: 'pbr', pbr: { baseColor: '#fff', roughness: 1, metalness: 0, textureSet } });
  const setOf = (textureSet: string) => migrate({ schemaVersion: 2, materials: [brick(textureSet)] }).materials[0].pbr?.textureSet;
  expect(setOf('white_bricks')).not.toBe('white_bricks');
  expect(setOf('red_brick')).toBe('red_brick');
});
