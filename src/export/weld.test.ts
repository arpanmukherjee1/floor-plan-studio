import { BoxGeometry, Mesh, SphereGeometry } from 'three';
import { expect, it } from 'vitest';
import { weld } from './weld';

it('shares points on smooth surfaces, keeps hard edges, and leaves the original alone', () => {
  const round = new SphereGeometry(1, 32, 16).toNonIndexed();
  const box = new BoxGeometry().toNonIndexed();
  const [a, b] = [new Mesh(round), new Mesh(box)];
  a.add(b);
  const before = round.attributes.position.count;
  weld(a);
  expect(a.geometry.attributes.position.count).toBeLessThan(before / 4);
  expect(a.geometry.index!.count).toBe(before);
  expect(b.geometry.attributes.position.count).toBe(24); // 4 corners on each of 6 sides
  expect(round.attributes.position.count).toBe(before);
});
