import { describe, expect, it } from 'vitest';
import { buildPart } from '../buildPart';
import { PRESETS } from '../model/partFactory';
import { toMesh } from './toMesh';

const extent = (p: Parameters<typeof buildPart>[0]) => {
  const b = buildPart(p).boundingBox!;
  return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
};

describe('toMesh', () => {
  it.each(PRESETS.map((p) => p.id))('keeps the size of %s', (id) => {
    for (const over of [{}, { subdivision: 2 }, { twist: 0.6, bend: 0.4 }]) {
      const part = { ...PRESETS.find((p) => p.id === id)!.make('m'), ...over };
      const mesh = toMesh(part);
      expect(mesh.shape).toBe('mesh');
      const [a, b] = [extent(part), extent(mesh)];
      // low-poly cages of round shapes cut a few percent off
      a.forEach((v, i) => expect(Math.abs(v - b[i]), `${JSON.stringify(over)} axis ${i}`).toBeLessThan(Math.max(...a) * 0.16));
    }
  });
});
