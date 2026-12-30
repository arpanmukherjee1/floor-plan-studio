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
  leftMaterialId: z.string().optional(),
  rightMaterialId: z.string().optional(),
  stretches: z.array(z.object({ side: z.enum(['left', 'right']), from: z.number(), to: z.number(), materialId: z.string() })).optional(),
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
  style: z.string().optional(),
  materialId: z.string().optional(),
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
    z.object({ kind: z.literal('custom'), customObjectId: z.string() }),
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

const system = z.enum(['power', 'lighting', 'data', 'coldWater', 'hotWater', 'drainage', 'rainwater', 'ventilation', 'heating', 'gas', 'fire']);

const services = z.object({
  points: z.array(
    z.object({
      id: z.string(),
      system,
      kind: z.string(),
      position: vec3,
      rotationY: z.number(),
      wallId: z.string().optional(),
      itemId: z.string().optional(),
      circuitId: z.string().optional(),
      label: z.string().optional(),
      load: z.number().optional(),
      auto: z.boolean().optional(),
    }),
  ),
  runs: z.array(
    z.object({
      id: z.string(),
      system,
      path: z.array(vec3),
      size: z.number(),
      fromId: z.string().optional(),
      toId: z.string().optional(),
      circuitId: z.string().optional(),
      slope: z.number().optional(),
      label: z.string().optional(),
      auto: z.boolean().optional(),
    }),
  ),
  circuits: z.array(z.object({ id: z.string(), name: z.string(), system, breaker: z.number(), cable: z.number(), rcd: z.boolean() })),
});

const member = z.object({
  id: z.string(),
  kind: z.enum(['column', 'beam', 'truss', 'purlin', 'brace', 'footing', 'stripFooting', 'step']),
  from: vec3,
  to: vec3,
  section: z.object({ shape: z.enum(['rect', 'round', 'I', 'truss']), w: z.number(), d: z.number() }),
  materialId: z.string(),
  rotation: z.number().optional(),
  label: z.string().optional(),
  auto: z.boolean().optional(),
});

const marking = z.object({
  id: z.string(),
  name: z.string(),
  points: z.array(vec2),
  closed: z.boolean(),
  filled: z.boolean(),
  width: z.number(),
  color: z.string(),
  dash: z.number().optional(),
  group: z.string().optional(),
  floorId: z.string().optional(),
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
  services: services.optional(),
  structure: z.array(member).optional(),
  scan: z
    .object({ assetId: z.string(), offset: vec3, rotationY: z.number(), visible: z.boolean(), opacity: z.number() })
    .optional(),
});

const customPart = z.object({
  id: z.string(),
  name: z.string(),
  shape: z.enum(['box', 'cylinder', 'cone', 'sphere', 'torus', 'lathe', 'extrude', 'mesh']),
  size: vec3,
  position: vec3,
  rotation: vec3,
  materialId: z.string(),
  bevel: z.number(),
  subdivision: z.number().int().min(0).max(3),
  taper: z.number(),
  twist: z.number(),
  bend: z.number(),
  profile: z.array(vec2).optional(),
  mesh: z.object({ positions: z.array(z.number()), faces: z.array(z.array(z.number().int())) }).optional(),
  wrinkle: z.number().optional(),
  texture: z.object({ scale: z.number().positive(), rotation: z.number(), x: z.number(), y: z.number() }).optional(),
  group: z.string().optional(),
  hidden: z.boolean().optional(),
});

const animation = z.object({
  duration: z.number().positive(),
  repeat: z.enum(['loop', 'pingpong', 'once']),
  trigger: z.enum(['always', 'near', 'click']),
  tracks: z.array(
    z.object({
      id: z.string(),
      target: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('part'), id: z.string() }),
        z.object({ kind: z.literal('group'), name: z.string() }),
        z.object({ kind: z.literal('object') }),
      ]),
      channel: z.enum(['move', 'turn', 'size']),
      axis: z.enum(['x', 'y', 'z']),
      keys: z.array(z.object({ t: z.number(), v: z.number() })),
      easing: z.enum(['linear', 'smooth', 'bounce', 'step']),
      pivot: vec3.optional(),
    }),
  ),
});

const customObject = z.object({
  id: z.string(),
  name: z.string(),
  parts: z.array(customPart),
  mount: z.enum(['floor', 'wall', 'ceiling', 'surface']).optional(),
  thumbnail: z.string().optional(),
  animation: animation.optional(),
});

const site = z.object({
  groundMaterialId: z.string(),
  facadeMaterialId: z.string(),
  zones: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.enum(['lawn', 'patio', 'deck', 'path', 'driveway', 'bed', 'gravel', 'pool', 'pitch', 'court', 'road']),
      boundary: z.array(vec2),
      materialId: z.string(),
      height: z.number(),
      planting: z
        .enum(['mixed', 'lavender', 'grasses', 'flowers', 'shrubs', 'box', 'groundcover', 'maple', 'olive', 'birch', 'cherry', 'cypress'])
        .optional(),
    }),
  ),
  fences: z.array(
    z.object({
      id: z.string(),
      points: z.array(vec2),
      height: z.number(),
      style: z.enum(['slat', 'picket', 'hedge', 'wall']),
      materialId: z.string(),
    }),
  ),
  roof: z.object({
    kind: z.enum(['none', 'flat', 'gable', 'hip']),
    pitchDeg: z.number(),
    overhang: z.number(),
    materialId: z.string(),
  }),
  sky: z.enum(['day', 'sunset', 'garden', 'night']),
  timeOfDay: z.number(),
  northDeg: z.number(),
  markings: z.array(marking).optional(),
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

const viewpoint = z.object({
  id: z.string(),
  name: z.string(),
  position: z.tuple([z.number(), z.number(), z.number()]),
  target: z.tuple([z.number(), z.number(), z.number()]),
  fov: z.number(),
  mode: z.enum(['firstPerson', 'orbit']),
  floorId: z.string().nullable(),
});

const point3 = z.tuple([z.number(), z.number(), z.number()]);
const span = z.tuple([z.number(), z.number()]);
const film = z.object({
  id: z.string(),
  name: z.string(),
  shots: z.array(
    z.object({
      id: z.string(),
      duration: z.number().positive(),
      caption: z.string().optional(),
      camera: z.array(z.object({ position: point3, target: point3 })).min(1),
      fov: z.number(),
      timeOfDay: span.optional(),
      build: span.optional(),
      systems: z.array(system).optional(),
    }),
  ),
});

const settings = z
  .object({
    units: z.enum(['metric', 'imperial']),
    gridSize: z.number(),
    snap: z.object({ grid: z.boolean(), endpoint: z.boolean(), angle: z.boolean(), angleStepDeg: z.number() }),
    defaultWallThickness: z.number(),
    defaultWallHeight: z.number(),
    buildingCode: z.enum(['eu', 'in', 'us']).optional(),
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
  customObjects: z.array(customObject),
  site,
  viewpoints: z.array(viewpoint).optional(),
  films: z.array(film).optional(),
  settings,
  thumbnailDataUrl: z.string().optional(),
});
