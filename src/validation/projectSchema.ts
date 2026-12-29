import { z } from 'zod';

const vec2 = z.object({ x: z.number(), y: z.number() });
const vec3 = z.object({ x: z.number(), y: z.number(), z: z.number() });
const transform = z.object({
  position: vec3,
  rotationY: z.number(),
  rotation: vec3.optional(),
  scale: vec3,
});

const wall = z.object({
  id: z.string(),
  start: vec2,
  end: vec2,
  thickness: z.number(),
  height: z.number(),
});

const opening = z.object({
  id: z.string(),
  kind: z.enum(['door', 'window', 'opening']),
  hostWallId: z.string(),
  offset: z.number(),
  width: z.number(),
  height: z.number(),
  sillHeight: z.number(),
  flipHinge: z.boolean().optional(),
  flipFacing: z.boolean().optional(),
  catalogItemId: z.string().optional(),
});

const room = z.object({
  id: z.string(),
  name: z.string(),
  boundary: z.array(vec2),
  wallIds: z.array(z.string()).optional(),
  floorMaterialId: z.string(),
  ceilingMaterialId: z.string(),
  areaSqm: z.number(),
  auto: z.boolean(),
});

const placedItem = z.object({
  id: z.string(),
  source: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('catalog'), catalogItemId: z.string() }),
    z.object({ kind: z.literal('uploaded'), assetId: z.string() }),
  ]),
  transform,
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).optional(),
  materialOverrides: z.record(z.string(), z.string()).optional(),
  name: z.string().optional(),
  locked: z.boolean().optional(),
});

const pinnedNote = z.object({
  id: z.string(),
  position: vec2,
  title: z.string(),
  body: z.string(),
  color: z.string().optional(),
  resolved: z.boolean().optional(),
});

const floor = z.object({
  id: z.string(),
  name: z.string(),
  index: z.number(),
  elevation: z.number(),
  height: z.number(),
  walls: z.array(wall),
  rooms: z.array(room),
  openings: z.array(opening),
  items: z.array(placedItem),
  notes: z.array(pinnedNote),
  visible: z.boolean(),
});

const materialDef = z
  .object({
    id: z.string(),
    name: z.string(),
    kind: z.enum(['pbr', 'flat']),
    flatColor: z.string(),
  })
  .passthrough();

const projectNote = z.object({
  id: z.string(),
  type: z.enum(['text', 'checklist']),
  title: z.string().optional(),
  body: z.string().optional(),
  items: z.array(z.object({ id: z.string(), text: z.string(), done: z.boolean() })).optional(),
  order: z.number(),
});

const settings = z
  .object({
    units: z.enum(['metric', 'imperial']),
    gridSize: z.number(),
    snap: z.object({ grid: z.boolean(), endpoint: z.boolean(), angle: z.boolean(), angleStepDeg: z.number() }),
    defaultWallThickness: z.number(),
    defaultWallHeight: z.number(),
  })
  .passthrough();

export const projectSchema = z.object({
  schemaVersion: z.number(),
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  building: z.object({ id: z.string(), floors: z.array(floor).min(1) }),
  uploadedAssets: z.array(z.object({ id: z.string(), name: z.string() }).passthrough()),
  materials: z.array(materialDef),
  projectNotes: z.array(projectNote),
  settings,
  thumbnailDataUrl: z.string().optional(),
});
