import { describe, expect, it } from 'vitest';
import { createSampleProject } from '../../sample/sampleProject';
import { migrate } from '../../persistence/migrations/migrate';
import { projectSchema } from '../../validation/projectSchema';
import { rect } from '../geometry/polygon';
import { planBed, PLANTINGS, TREES, type PlantKind } from './plantingPlan';

const bed = rect(0, 0, 9, 2);
const pit = rect(0, 0, 1.2, 1.2);
const trees = (kinds: { kind: PlantKind }[]) => kinds.filter((p) => (TREES as readonly PlantKind[]).includes(p.kind));

describe('bed planting', () => {
  it('unset means the mixed border', () => {
    expect(planBed({ boundary: bed })).toEqual(planBed({ boundary: bed, planting: 'mixed' }));
  });
  it('grows the chosen tree, one in a pit and a row in a long bed', () => {
    for (const planting of TREES) {
      expect(trees(planBed({ boundary: pit, planting })).map((p) => p.kind)).toEqual([planting]);
      const row = trees(planBed({ boundary: bed, planting }));
      expect(row.length).toBeGreaterThan(1);
      expect(new Set(row.map((p) => p.kind))).toEqual(new Set([planting]));
    }
  });
  it('plants a single group without trees, also in a small pit', () => {
    const kinds = new Set(planBed({ boundary: pit, planting: 'lavender' }).map((p) => p.kind));
    expect(kinds).toEqual(new Set(['lavender', 'cover']));
    for (const { value } of PLANTINGS) expect(planBed({ boundary: bed, planting: value }).length).toBeGreaterThan(3);
  });
  it('is stored and optional: a version 2 project opens unchanged', () => {
    const p = structuredClone(createSampleProject());
    p.site.zones = PLANTINGS.map(({ value }, i) => ({ id: `z${i}`, name: 'Bed', kind: 'bed', boundary: bed, materialId: 'mat.stone.concrete', height: 0.1, planting: value }));
    expect(projectSchema.parse(p).site.zones.map((z) => z.planting)).toEqual(PLANTINGS.map((x) => x.value));
    const old = structuredClone(p);
    old.schemaVersion = 2;
    for (const z of old.site.zones) delete z.planting;
    const opened = migrate(structuredClone(old));
    expect(opened.site).toEqual(old.site);
    expect(projectSchema.safeParse(opened).success).toBe(true);
  });
  it('gives old projects the clean white brick but keeps an edited one', () => {
    const p = structuredClone(createSampleProject());
    p.schemaVersion = 2;
    const brick = p.materials.find((m) => m.id === 'mat.brick.white')!;
    brick.pbr = { baseColor: '#d8d4cc', roughness: 0.8, metalness: 0, textureSet: 'white_bricks', tileSize: 2 };
    expect(migrate(structuredClone(p)).materials.find((m) => m.id === brick.id)!.pbr!.textureSet).toBe('red_brick');
    brick.pbr.textureSet = 'stacked_stone_wall';
    expect(migrate(structuredClone(p)).materials.find((m) => m.id === brick.id)!.pbr!.textureSet).toBe('stacked_stone_wall');
  });
});
