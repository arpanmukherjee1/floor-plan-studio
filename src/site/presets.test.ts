import { describe, expect, it } from 'vitest';
import { createSampleProject } from '../sample/sampleProject';
import { createEmptyProject } from '../lib/factory';
import { groundOutlines } from './geometry/buildingOutline';
import { edgeDistance, pointInPolygon } from './geometry/polygon';
import { planBed } from './planting/plantingPlan';
import { buildPreset, PRESETS } from './presets';

const { building } = createSampleProject();
const [house] = groundOutlines(building);

describe.each(PRESETS.map((p) => p.id))('preset %s', (id) => {
  const layout = buildPreset(id, building);

  it('keeps zones and fences out of the house', () => {
    const points = [...layout.zones.flatMap((z) => z.boundary), ...layout.fences.flatMap((f) => f.points)];
    for (const p of points) expect(pointInPolygon(p, house) && edgeDistance(p, house) > 0.01).toBe(false);
  });
  it('leads a path to the front door', () => {
    // the sample's front door is at (2, 0), looking towards -y
    const path = layout.zones.find((z) => z.kind === 'path')!;
    expect(pointInPolygon({ x: 2, y: -1 }, path.boundary)).toBe(true);
  });
  it('plants every bed', () => {
    for (const z of layout.zones.filter((x) => x.kind === 'bed')) expect(planBed({ ...z, id: 'x' }).length).toBeGreaterThan(3);
  });
  it('works without a building', () => {
    expect(buildPreset(id, createEmptyProject().building).zones.length).toBeGreaterThan(4);
  });
});
