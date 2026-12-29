import type { CustomPart, MaterialDef } from '../../types/model';
import { leafCage, mergeCages, tubeCage } from '../geometry/cageShapes';
import { encodeProfile, type ProfilePoint } from '../geometry/profile';
import { makePart, meshPart } from '../model/partFactory';

/** Finishes the built-in palette has no match for. Added to the project when a template needs them. */
const pbr = (id: string, name: string, category: MaterialDef['category'], baseColor: string, p: Partial<NonNullable<MaterialDef['pbr']>>): MaterialDef => ({
  id, name, kind: 'pbr', category, flatColor: baseColor, pbr: { baseColor, roughness: 0.8, metalness: 0, ...p },
});

export const TEMPLATE_MATERIALS: MaterialDef[] = [
  pbr('mat.object.shade', 'Lit Linen Shade', 'fabric', '#f1e4cb', { textureSet: 'rough_linen', tileSize: 0.35, tint: true, roughness: 0.95, emissive: '#ffc58a', emissiveIntensity: 0.6 }),
  pbr('mat.object.bulb', 'Warm Bulb', 'glass', '#fff3dc', { roughness: 0.3, emissive: '#ffd9a0', emissiveIntensity: 3 }),
  pbr('mat.object.stoneware', 'Sand Stoneware', 'stone', '#cdbda4', { textureSet: 'brushed_concrete', tileSize: 0.5, tint: true, roughness: 0.55, normalScale: 0.6 }),
  pbr('mat.object.celadon', 'Celadon Glaze', 'other', '#7f9488', { textureSet: 'brushed_concrete', tileSize: 0.4, tint: true, roughness: 0.22, normalScale: 0.08, clearcoat: 0.7 }),
  pbr('mat.object.enamel', 'Satin Green Enamel', 'metal', '#3d5245', { roughness: 0.48 }),
  pbr('mat.object.stonepot', 'Cast Concrete', 'stone', '#b3aea5', { textureSet: 'brushed_concrete', tileSize: 1.1, tint: true, roughness: 0.75, normalScale: 0.8 }),
  pbr('mat.object.soil', 'Potting Soil', 'plant', '#4a3a2e', { textureSet: 'gravel_floor_02', tileSize: 0.35, tint: true, roughness: 1, normalScale: 1.6 }),
  pbr('mat.object.leaf', 'Leaf Green', 'plant', '#66824c', { textureSet: 'velour_velvet', tileSize: 0.3, tint: true, roughness: 0.48, normalScale: 0.5, sheen: 0.2 }),
  pbr('mat.object.leafpale', 'Dried Sage', 'plant', '#76855f', { roughness: 0.7, sheen: 0.3 }),
  pbr('mat.object.twig', 'Twig', 'wood', '#6d5540', { textureSet: 'bark_brown_02', tileSize: 0.3, tint: true, roughness: 0.9 }),
];

const c = (x: number, y: number): ProfilePoint => ({ x, y, corner: true });
const s = (x: number, y: number): ProfilePoint => ({ x, y, corner: false });
const TAU = Math.PI * 2;

/** Table lamp: glazed body, brass neck, drum shade that glows. */
export function lamp(): CustomPart[] {
  const body = encodeProfile([c(0, 0), c(0.62, 0), s(0.7, 0.03), s(0.98, 0.3), s(0.92, 0.55), s(0.5, 0.82), s(0.24, 0.94), c(0.22, 1), c(0, 1)]);
  const shade = encodeProfile([c(1, 0), c(0.86, 1), c(0.85, 1), c(0.99, 0)]);
  const [r, y0, h] = [0.19, 0.335, 0.23];
  return [
    makePart('cylinder', [0.15, 0.014, 0.15], { name: 'Foot', mat: 'mat.metal.brass', at: [0, 0.007, 0], bevel: 0.003 }),
    makePart('lathe', [0.21, 0.27, 0.21], { name: 'Body', mat: 'mat.object.celadon', at: [0, 0.149, 0], sub: 3, profile: body }),
    makePart('cylinder', [0.026, 0.035, 0.026], { name: 'Collar', mat: 'mat.metal.brass', at: [0, 0.3, 0], bevel: 0.003 }),
    makePart('cylinder', [0.012, 0.13, 0.012], { name: 'Neck', mat: 'mat.metal.brass', at: [0, 0.38, 0] }),
    makePart('cylinder', [0.034, 0.05, 0.034], { name: 'Socket', mat: 'mat.metal.brass', at: [0, 0.42, 0], bevel: 0.004 }),
    makePart('sphere', [0.062, 0.075, 0.062], { name: 'Bulb', mat: 'mat.object.bulb', at: [0, 0.475, 0] }),
    meshPart(mergeCages([0, 1, 2].map((i) => {
      const a = (i / 3) * TAU + 0.5, k = r * 0.855;
      return tubeCage([[0, y0 + h - 0.02, 0], [Math.sin(a) * k * 0.5, y0 + h - 0.014, Math.cos(a) * k * 0.5], [Math.sin(a) * k, y0 + h - 0.008, Math.cos(a) * k]], 0.002, false, 6);
    })), { name: 'Shade spider', mat: 'mat.metal.brass' }),
    makePart('cylinder', [0.004, 0.09, 0.004], { name: 'Rod', mat: 'mat.metal.brass', at: [0, 0.525, 0] }),
    makePart('sphere', [0.018, 0.022, 0.018], { name: 'Finial', mat: 'mat.metal.brass', at: [0, 0.572, 0] }),
    makePart('lathe', [r * 2, h, r * 2], { name: 'Shade', mat: 'mat.object.shade', at: [0, y0 + h / 2, 0], profile: shade }),
    makePart('torus', [r * 2 + 0.004, 0.006, r * 2 + 0.004], { name: 'Shade rim bottom', mat: 'mat.object.shade', at: [0, y0 + 0.001, 0] }),
    makePart('torus', [r * 1.72 + 0.004, 0.006, r * 1.72 + 0.004], { name: 'Shade rim top', mat: 'mat.object.shade', at: [0, y0 + h - 0.001, 0] }),
  ];
}

/** Pendant lamp: spun metal dome, pale inside, on a textile cord. Modelled from the rim up. */
export function pendant(): CustomPart[] {
  const [R, H, cord] = [0.23, 0.22, 0.95];
  const outer = encodeProfile([c(1, 0), s(0.985, 0.08), s(0.86, 0.45), s(0.55, 0.78), s(0.25, 0.92), c(0.13, 1), c(0, 1)]);
  const inner = encodeProfile([c(0.975, 0), s(0.96, 0.08), s(0.835, 0.45), s(0.52, 0.77), s(0.22, 0.9), c(0, 0.92)]);
  return [
    makePart('lathe', [R * 2, H, R * 2], { name: 'Dome', mat: 'mat.object.enamel', at: [0, H / 2, 0], sub: 3, profile: outer }),
    makePart('lathe', [R * 2, H, R * 2], { name: 'Dome lining', mat: 'mat.fixed.shadeinner', at: [0, H / 2, 0], sub: 3, profile: inner }),
    makePart('torus', [R * 2 + 0.003, 0.006, R * 2 + 0.003], { name: 'Rim', mat: 'mat.metal.brass', at: [0, 0.001, 0] }),
    makePart('sphere', [0.085, 0.1, 0.085], { name: 'Bulb', mat: 'mat.fixed.bulb', at: [0, 0.085, 0] }),
    makePart('cylinder', [0.036, 0.05, 0.036], { name: 'Socket', mat: 'mat.metal.brass', at: [0, H - 0.055, 0], bevel: 0.004 }),
    makePart('cylinder', [0.05, 0.045, 0.05], { name: 'Cap', mat: 'mat.metal.brass', at: [0, H + 0.02, 0], bevel: 0.006 }),
    makePart('cone', [0.022, 0.03, 0.022], { name: 'Cord grip', mat: 'mat.metal.brass', at: [0, H + 0.055, 0] }),
    makePart('cylinder', [0.0065, cord, 0.0065], { name: 'Cord', mat: 'mat.fabric.charcoal', at: [0, H + 0.04 + cord / 2, 0] }),
    makePart('cylinder', [0.11, 0.025, 0.11], { name: 'Ceiling cap', mat: 'mat.metal.brass', at: [0, H + 0.04 + cord, 0], bevel: 0.007 }),
  ];
}

/** Hand-thrown stoneware vase with an open neck and dried sage stems. */
export function vase(): CustomPart[] {
  const H = 0.3;
  const profile = encodeProfile([
    c(0, 0), c(0.5, 0), s(0.56, 0.02), s(0.93, 0.27), s(0.97, 0.47), s(0.66, 0.74), s(0.36, 0.87), s(0.37, 0.95), s(0.45, 0.995),
    s(0.42, 1), s(0.34, 0.95), s(0.3, 0.87), s(0.6, 0.72), s(0.88, 0.47), s(0.84, 0.27), s(0.5, 0.07), c(0, 0.05),
  ]);
  const stems = [[0.3, 0.2, 0.34], [1.7, 0.3, 0.26], [2.9, 0.24, 0.3], [4.1, 0.34, 0.24], [5.3, 0.17, 0.4]];
  const twigs = [], leaves = [];
  for (const [dir, spread, rise] of stems) {
    const at = (t: number): [number, number, number] => {
      const k = 0.008 + 0.05 * Math.min(t, 0.35) + spread * 1.7 * Math.max(0, t - 0.32) ** 1.4; // straight up through the neck
      return [Math.sin(dir + t * 0.35) * k, 0.12 + (H - 0.12) * Math.min(1, t * 3) + rise * Math.max(0, t - 0.32) * 1.45, Math.cos(dir + t * 0.35) * k];
    };
    twigs.push(tubeCage([0, 0.18, 0.34, 0.52, 0.76, 1].map(at), (t) => 0.0026 - 0.0016 * t, false, 5));
    for (let i = 0; i < 13; i++) {
      const t = 0.42 + (0.58 * i) / 12;
      leaves.push(leafCage({
        base: at(t), length: 0.068 - 0.026 * (i / 12), width: 0.034 - 0.012 * (i / 12), heading: dir + (i % 2 ? 1.25 : -1.25) + i * 0.4,
        lean: i === 12 ? 0.3 : 1.2, curl: 0.35, twist: 0.3, belly: 0.5,
      }));
    }
  }
  return [
    makePart('lathe', [0.24, H, 0.24], { name: 'Vase', mat: 'mat.object.stoneware', at: [0, H / 2, 0], sub: 3, profile }),
    meshPart(mergeCages(twigs), { name: 'Stems', mat: 'mat.object.twig' }),
    meshPart(mergeCages(leaves), { name: 'Leaves', mat: 'mat.object.leafpale', sub: 1 }),
  ];
}

/** Cast concrete pot on an oak stand, planted with a snake plant. */
export function planter(): CustomPart[] {
  const [R, H, y0] = [0.36, 0.33, 0.13];
  const pot = encodeProfile([c(0, 0), c(0.74, 0), s(0.86, 0.06), s(0.97, 0.5), c(1, 1), c(0.91, 1), s(0.89, 0.5), c(0.8, 0.1), c(0, 0.1)]);
  const stand: CustomPart[] = [0, 1, 2, 3].map((i) => {
    const a = (i / 4) * TAU + Math.PI / 4, k = R / 2 + 0.022;
    return makePart('box', [0.03, 0.32, 0.03], { name: `Stand leg ${i + 1}`, mat: 'mat.wood.walnut', at: [Math.sin(a) * k, 0.16, Math.cos(a) * k], rot: [0, a, 0], bevel: 0.005 });
  });
  const bars = [0, 1].map((i) =>
    makePart('box', [R + 0.03, 0.028, 0.026], { name: `Stand bar ${i + 1}`, mat: 'mat.wood.walnut', at: [0, y0 - 0.015 - i * 0.0005, 0], rot: [0, Math.PI / 4 + (i * Math.PI) / 2, 0], bevel: 0.003 }),
  );
  const leaves = Array.from({ length: 19 }, (_, i) => {
    const k = Math.sqrt((i + 0.4) / 19), a = i * 2.39996; // sunflower spacing
    return leafCage({
      base: [Math.sin(a) * k * 0.1, y0 + H - 0.045, Math.cos(a) * k * 0.1], length: 0.66 - 0.3 * k + 0.09 * Math.sin(i * 5.1), width: 0.056 + 0.012 * Math.sin(i * 3.3),
      heading: a, lean: 0.03 + 0.13 * k, curl: 0.12 + 0.16 * k, twist: 0.9 * Math.sin(i * 2.7), belly: 0.45,
    });
  });
  return [
    makePart('lathe', [R, H, R], { name: 'Pot', mat: 'mat.object.stonepot', at: [0, y0 + H / 2, 0], sub: 3, bevel: 0.004, profile: pot }),
    makePart('sphere', [R * 0.9, 0.05, R * 0.9], { name: 'Soil', mat: 'mat.object.soil', at: [0, y0 + H - 0.055, 0] }),
    meshPart(mergeCages(leaves), { name: 'Leaves', mat: 'mat.object.leaf' }),
    ...stand,
    ...bars,
  ];
}
