import { z } from 'zod';
import { FENCE_DEFAULTS, ZONE_DEFAULTS } from '../../site/constants';
import { orient } from '../../site/geometry/polygon';
import { layOutPreset } from '../../site/siteTools';
import type { SiteZoneKind } from '../../types/model';
import { defineTool, point } from './define';
import { doc, find, materialId, project, pt, short } from './lookup';

const ZONES = ['lawn', 'patio', 'deck', 'path', 'driveway', 'bed', 'gravel', 'pool', 'pitch', 'court', 'road'] as const satisfies readonly SiteZoneKind[];
const PLANTING = ['mixed', 'lavender', 'grasses', 'flowers', 'shrubs', 'box', 'groundcover', 'maple', 'olive', 'birch', 'cherry', 'cypress'] as const;
const zone = {
  name: z.string().max(60).optional(),
  height: z.number().min(0).max(20).optional().describe('Above ground; depth for a pool'),
  material: z.string().optional(),
  planting: z.enum(PLANTING).optional().describe('Beds only. The last five are trees'),
};

export const editOutdoors = defineTool({
  name: 'edit_outdoors',
  description:
    'Everything outside the walls: roof, facade, ground, sky and time of day, areas (lawn, patio, deck, path, driveway, planting bed, gravel, pool, pitch, court, road) and fences, or a ready garden layout around the building. ' +
    'Trees are planting beds with a tree species. Garden furniture is placed with place_items. Coordinates are the same as inside.',
  input: z.object({
    layout: z.enum(['modern', 'courtyard', 'suburban']).optional().describe('Replaces all areas, fences and the roof. Applied first'),
    remove: z.array(z.string()).max(300).optional().describe('Ids of areas or fences'),
    ground: z.string().optional().describe('Material'),
    facade: z.string().optional().describe('Material of the outer walls'),
    roof: z.object({ kind: z.enum(['none', 'flat', 'gable', 'hip']).optional(), pitchDeg: z.number().min(3).max(70).optional(), overhang: z.number().min(0).max(5).optional(), material: z.string().optional() }).optional(),
    sky: z.enum(['day', 'sunset', 'garden', 'night']).optional(),
    timeOfDay: z.number().min(0).max(24).optional().describe('Hours; moves the sun'),
    northDeg: z.number().min(-360).max(360).optional().describe('North, clockwise from the top of the page'),
    areas: z.array(z.object({ kind: z.enum(ZONES), corners: z.array(point).min(3).max(100), ...zone })).max(100).optional(),
    changeAreas: z.array(z.object({ id: z.string(), corners: z.array(point).min(3).max(100).optional(), ...zone })).max(100).optional(),
    fences: z.array(z.object({ style: z.enum(['slat', 'picket', 'hedge', 'wall']), points: z.array(point).min(2).max(100), height: z.number().min(0.2).max(20).optional(), material: z.string().optional() })).max(100).optional(),
  }),
  run: (input) => {
    const ps = project();
    if (input.layout) {
      if (!doc().building.floors.some((f) => f.walls.length)) throw new Error('A garden layout needs a building. Draw walls first.');
      layOutPreset(input.layout);
    }
    const { zones, fences, roof } = doc().site;
    if (input.remove?.length) ps.removeSiteEntities(input.remove.map((r) => find([...zones, ...fences], r, 'area or fence').id));
    const { material: roofMaterial, ...roofPatch } = input.roof ?? {};
    ps.updateSite({
      ...(input.ground && { groundMaterialId: materialId(input.ground) }),
      ...(input.facade && { facadeMaterialId: materialId(input.facade) }),
      ...(input.roof && { roof: { ...roof, ...roofPatch, ...(roofMaterial && { materialId: materialId(roofMaterial) }) } }),
      ...(input.sky && { sky: input.sky }),
      ...(input.timeOfDay !== undefined && { timeOfDay: input.timeOfDay }),
      ...(input.northDeg !== undefined && { northDeg: ((input.northDeg % 360) + 360) % 360 }),
    });
    const boundary = (corners: [number, number][]) => orient(corners.map(([x, y]) => ({ x, y })));
    for (const a of input.areas ?? []) {
      const d = ZONE_DEFAULTS[a.kind];
      ps.addZone({ kind: a.kind, name: a.name ?? d.name, height: a.height ?? d.height, materialId: a.material ? materialId(a.material) : d.materialId, boundary: boundary(a.corners), ...(a.planting && { planting: a.planting }) });
    }
    for (const a of input.changeAreas ?? [])
      ps.updateZone(find(doc().site.zones, a.id, 'area').id, {
        ...(a.corners && { boundary: boundary(a.corners) }), ...(a.name && { name: a.name }), ...(a.height !== undefined && { height: a.height }),
        ...(a.material && { materialId: materialId(a.material) }), ...(a.planting && { planting: a.planting }),
      });
    for (const f of input.fences ?? []) {
      const d = FENCE_DEFAULTS[f.style];
      ps.addFence({ style: f.style, height: f.height ?? d.height, materialId: f.material ? materialId(f.material) : d.materialId, points: f.points.map(([x, y]) => ({ x, y })) });
    }
    const site = doc().site;
    return {
      areas: site.zones.map((z2) => ({ id: short(z2.id), kind: z2.kind, name: z2.name, from: pt(z2.boundary[0]) })),
      fences: site.fences.map((f) => ({ id: short(f.id), style: f.style })),
      roof: site.roof.kind,
    };
  },
});
