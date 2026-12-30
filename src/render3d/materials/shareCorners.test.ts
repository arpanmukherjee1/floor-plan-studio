import { BoxGeometry, SphereGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { shareCorners } from './shareCorners';

describe('shareCorners', () => {
  it('draws the same triangles from fewer points', () => {
    const loose = new SphereGeometry(1, 24, 16).toNonIndexed();
    const shared = shareCorners(loose);
    expect(shared.attributes.position.count).toBeLessThan(loose.attributes.position.count / 4);
    for (const name of ['position', 'normal', 'uv']) expect(shared.toNonIndexed().attributes[name].array).toEqual(loose.attributes[name].array);
  });

  it('keeps hard edges apart', () => {
    const shared = shareCorners(new BoxGeometry(1, 1, 1).toNonIndexed());
    expect(shared.attributes.position.count).toBe(24);
  });

  it('leaves indexed geometry alone', () => {
    const box = new BoxGeometry(1, 1, 1);
    expect(shareCorners(box)).toBe(box);
  });
});
