import { z } from 'zod';
import { newId } from '../../lib/id';
import { partsExtents } from '../../objects/bounds';
import { encodeProfile } from '../../objects/geometry/profile';
import { makePart } from '../../objects/model/partFactory';
import { TEXTURE_SETS } from './textures';
import type { CustomObject, CustomPart } from '../../types/model';
import { defineTool, HEX } from './define';
import { doc, materialId, project, radians, round, short } from './lookup';

const triple = z.tuple([z.number().min(-200).max(200), z.number().min(-200).max(200), z.number().min(-200).max(200)]);
const size = z.tuple([z.number().min(0.001).max(200), z.number().min(0.001).max(200), z.number().min(0.001).max(200)]);

const part = z.object({
  name: z.string().max(60),
  shape: z.enum(['box', 'cylinder', 'cone', 'sphere', 'torus', 'lathe', 'extrude']).describe('lathe: outline turned about the upright axis. extrude: outline in x/y given thickness z. torus: a ring lying flat'),
  size: size.describe('[width x, height y, depth z] in metres'),
  at: triple.describe('Middle of the part; y up, 0 is the floor, front is +z'),
  rotate: triple.optional().describe('Degrees about x, y, z'),
  material: z.string(),
  bevel: z.number().min(0).max(1).optional().describe('Edge radius in metres. Real things have 0.002 to 0.02'),
  smooth: z.number().int().min(0).max(3).optional().describe('Subdivision: 2 for soft things such as cushions, and for curved outlines'),
  taper: z.number().min(-1).max(1).optional().describe('Top is 1 minus this as wide'),
  twist: z.number().min(-1080).max(1080).optional().describe('Degrees over the height'),
  bend: z.number().min(-270).max(270).optional().describe('Degrees over the height'),
  wrinkle: z.number().min(0).max(0.05).optional().describe('Folds in upholstery, metres'),
  outline: z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1), z.boolean().optional()])).min(2).max(80).optional()
    .describe('Points from 0 to 1, third value true for a sharp corner. lathe: [radius, height] from bottom to top; extrude: closed outline'),
  group: z.string().max(40).optional().describe('Parts that belong or move together'),
  repeat: z.object({ count: z.number().int().min(2).max(60), step: triple.optional(), turn: z.number().optional().describe('Degrees about the middle of the object per copy') }).optional().describe('Copies in a row or a circle'),
});
type PartSpec = z.infer<typeof part>;

function build(spec: PartSpec): CustomPart[] {
  const needsOutline = spec.shape === 'lathe' || spec.shape === 'extrude';
  if (needsOutline && !spec.outline) throw new Error(`Part "${spec.name}" is a ${spec.shape} and needs an outline.`);
  const one = (at: [number, number, number], rotate: [number, number, number], name: string) =>
    makePart(spec.shape, spec.size, {
      name, mat: materialId(spec.material), at, rot: [radians(rotate[0]), radians(rotate[1]), radians(rotate[2])], bevel: spec.bevel ?? 0.003, sub: spec.smooth,
      taper: spec.taper, twist: spec.twist && radians(spec.twist), bend: spec.bend && radians(spec.bend), wrinkle: spec.wrinkle, group: spec.group,
      ...(needsOutline && { profile: encodeProfile(spec.outline!.map(([x, y, corner]) => ({ x, y, corner: !!corner }))) }),
    });
  const [x, y, z0] = spec.at;
  const rotate = spec.rotate ?? [0, 0, 0];
  return Array.from({ length: spec.repeat?.count ?? 1 }, (_, i) => {
    const step = spec.repeat?.step ?? [0, 0, 0];
    const turn = (spec.repeat?.turn ?? 0) * i;
    const [c, s] = [Math.cos(radians(turn)), Math.sin(radians(turn))];
    const [px, pz] = [x + step[0] * i, z0 + step[2] * i];
    return one([c * px + s * pz, y + step[1] * i, -s * px + c * pz], [rotate[0], rotate[1] + turn, rotate[2]], i ? `${spec.name} ${i + 1}` : spec.name);
  });
}

export const makeObject = defineTool({
  name: 'make_object',
  description:
    'Builds a 3D object of the person\'s own from solid parts with real materials: furniture, lamps, machines, signs, sculptures, anything the catalog lacks. Then place it with place_items by its name. ' +
    'With `change` set to an existing own object, parts of the same name are replaced and others are added; `removeParts` takes parts away. Model it with real thicknesses and rounded edges, and enough parts to look real (a chair has 10 to 25).',
  input: z.object({
    name: z.string().min(1).max(60),
    change: z.string().optional().describe('Name or id of the own object to edit'),
    mount: z.enum(['floor', 'wall', 'ceiling', 'surface']).optional().describe('surface: stands on furniture. wall: back at z = 0. Default floor'),
    parts: z.array(part).max(120).optional(),
    removeParts: z.array(z.string()).max(200).optional(),
  }),
  run: ({ name, change, mount, parts = [], removeParts = [] }) => {
    const objects = doc().customObjects;
    const old = change ? objects.find((o) => o.id === change || short(o.id) === change || o.name.toLowerCase() === change.toLowerCase()) : undefined;
    if (change && !old) throw new Error(`There is no own object "${change}". There are: ${objects.map((o) => o.name).join(', ') || 'none'}.`);
    if (!old && objects.some((o) => o.name.toLowerCase() === name.toLowerCase())) throw new Error(`"${name}" exists already. Set change to edit it, or choose another name.`);
    const made = parts.flatMap(build);
    const base = (n: string) => n.replace(/ \d+$/, '');
    const replaced = new Set(parts.map((p) => p.name));
    const gone = new Set(removeParts);
    const kept = (old?.parts ?? []).filter((p) => !gone.has(p.name) && !replaced.has(p.name) && !replaced.has(base(p.name)));
    // animation and finishes point at part ids, so a replaced part keeps its own
    for (const p of made) p.id = old?.parts.find((o) => o.name === p.name)?.id ?? p.id;
    const all = [...kept, ...made];
    if (!all.length) throw new Error('An object needs at least one part.');
    const object: CustomObject = { ...old, id: old?.id ?? newId(), name, mount: mount ?? old?.mount ?? 'floor', parts: all, thumbnail: undefined };
    project().upsertCustomObject(object);
    const { min, max } = partsExtents(all);
    return { id: short(object.id), name, parts: [...new Set(all.map((p) => base(p.name)))], from: min.map(round), to: max.map(round) };
  },
});

export const makeMaterial = defineTool({
  name: 'make_material',
  description: 'Makes a new material, or changes one of the project, for walls, floors, furniture and own objects: a photo texture, tinted if a colour is given, or a plain finish such as metal, glass or a glowing surface. Returns its id.',
  input: z.object({
    name: z.string().min(1).max(60),
    change: z.string().optional().describe('Id or name of the material to change; it changes everywhere'),
    category: z.enum(['wood', 'tile', 'fabric', 'paint', 'metal', 'glass', 'stone', 'plant', 'other']).optional(),
    color: z.string().regex(HEX, 'must look like "#a1b2c3"').optional(),
    texture: z.enum(TEXTURE_SETS).optional(),
    keepTextureColors: z.boolean().optional().describe('Show the photo untinted'),
    tileSize: z.number().min(0.05).max(20).optional().describe('Metres covered by one repeat of the texture'),
    rotateTexture: z.number().min(-360).max(360).optional(),
    roughness: z.number().min(0).max(1).optional().describe('0 mirror, 1 chalk'),
    metalness: z.number().min(0).max(1).optional(),
    clearcoat: z.number().min(0).max(1).optional(),
    opacity: z.number().min(0.05).max(1).optional().describe('Below 1: glass'),
    glow: z.number().min(0).max(10).optional().describe('Gives off light in its own colour'),
  }),
  run: (m) => {
    const ps = project();
    const old = m.change ? doc().materials.find((x) => x.id === materialId(m.change!)) : undefined;
    const color = m.color ?? old?.pbr?.baseColor ?? '#cccccc';
    const texture = m.texture ?? old?.pbr?.textureSet;
    const next = {
      name: m.name,
      kind: 'pbr' as const,
      category: m.category ?? old?.category ?? ('other' as const),
      flatColor: color,
      ...(m.opacity !== undefined ? { transparent: m.opacity < 1, opacity: m.opacity } : {}),
      pbr: {
        ...old?.pbr,
        baseColor: color,
        roughness: m.roughness ?? old?.pbr?.roughness ?? 0.7,
        metalness: m.metalness ?? old?.pbr?.metalness ?? 0,
        ...(texture && { textureSet: texture, tileSize: m.tileSize ?? old?.pbr?.tileSize ?? 1.5, tint: m.keepTextureColors === undefined ? (m.color ? true : (old?.pbr?.tint ?? false)) : !m.keepTextureColors }),
        ...(m.rotateTexture !== undefined && { textureRotation: m.rotateTexture }),
        ...(m.clearcoat !== undefined && { clearcoat: m.clearcoat }),
        ...(m.opacity !== undefined && { transmission: m.opacity < 1 ? 1 : 0 }),
        ...(m.glow !== undefined && { emissive: color, emissiveIntensity: m.glow }),
      },
    };
    if (old) ps.updateMaterial(old.id, next);
    return { id: short(old?.id ?? ps.addMaterial(next)), name: m.name };
  },
});
