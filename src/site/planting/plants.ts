import { type BufferGeometry, type Material } from 'three';
import type { Quality } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { getMaterial } from '../../render3d/materials';
import type { PlantKind } from './plantingPlan';
import { foliageMaterial } from './foliageMaterial';
import { boxBall, flowers, fountainGrass, groundCover, lavender } from './plantGeometry';
import type { LeafBuilder } from './leafBuilder';
import { buildFarTree, buildTree, type TreeSpec } from './treeGeometry';

/** Plant kind -> the meshes it is drawn with. Built on first use and shared by every instance. */

export interface PlantPart {
  geometry: BufferGeometry;
  /** Used from a few metres away. */
  far?: BufferGeometry;
  material: (quality: Quality) => Material;
}

const bark = (baseColor?: string) => (quality: Quality) => {
  const scan = findMaterial([], 'mat.fixed.bark')!;
  return getMaterial({ ...scan, pbr: { ...scan.pbr!, tileSize: 1.2, ...(baseColor ? { baseColor, tint: true } : {}) } }, quality);
};

const leafy = (make: () => LeafBuilder, thin = 4) => (): PlantPart[] => {
  const leaves = make();
  return [{ geometry: leaves.build(), far: leaves.build(thin), material: foliageMaterial }];
};

const tree = (spec: TreeSpec) => (): PlantPart[] => {
  const t = buildTree(spec);
  return [...leafy(() => t.leaves)(), { geometry: t.bark, material: bark(spec.bark) }];
};

const MAPLE: TreeSpec = {
  seed: 'maple',
  height: 5.6,
  clear: 1.7,
  radius: 1.8,
  trunk: 0.075,
  stems: 1,
  leaf: { length: 0.095, width: 0.07, perTwig: 32, color: { h: 83, s: 32, l: 30 } },
  detail: 1,
};
const OLIVE: TreeSpec = {
  seed: 'olive',
  height: 3.7,
  clear: 0.9,
  radius: 1.25,
  trunk: 0.05,
  stems: 3,
  leaf: { length: 0.076, width: 0.023, perTwig: 26, color: { h: 78, s: 14, l: 39 } },
  detail: 0.7,
};
/** Airy crown on a white trunk. */
const BIRCH: TreeSpec = {
  ...MAPLE,
  seed: 'birch',
  height: 6.6,
  clear: 1.5,
  radius: 1.35,
  trunk: 0.06,
  bark: '#cfcac0',
  leaf: { length: 0.062, width: 0.047, perTwig: 27, color: { h: 76, s: 34, l: 34 } },
};
/** Ornamental cherry in blossom. */
const CHERRY: TreeSpec = {
  ...MAPLE,
  seed: 'cherry',
  height: 4.2,
  clear: 1.2,
  radius: 1.9,
  trunk: 0.07,
  bark: '#5d4940',
  leaf: { length: 0.042, width: 0.042, perTwig: 42, color: { h: 340, s: 48, l: 87 }, young: { h: 340, s: 30, l: 94 } },
};
/** Slim evergreen column. */
const CYPRESS: TreeSpec = {
  ...MAPLE,
  seed: 'cypress',
  height: 4.6,
  clear: 0.15,
  radius: 0.85,
  upright: 0.8,
  leaf: { length: 0.1, width: 0.036, perTwig: 34, color: { h: 104, s: 24, l: 22 } },
};

const LAUREL: TreeSpec = {
  seed: 'laurel',
  height: 1.25,
  clear: 0.12,
  radius: 0.5,
  trunk: 0.014,
  stems: 5,
  leaf: { length: 0.055, width: 0.029, perTwig: 17, color: { h: 92, s: 28, l: 27 } },
  detail: 0.42,
};
/** Evergreen with coppery young leaves. */
const PHOTINIA: TreeSpec = {
  ...LAUREL,
  seed: 'photinia',
  height: 1.5,
  leaf: { length: 0.057, width: 0.027, perTwig: 16, color: { h: 76, s: 30, l: 29 }, young: { h: 14, s: 38, l: 33 } },
};

const RECIPES: Record<PlantKind, () => PlantPart[]> = {
  maple: tree(MAPLE),
  olive: tree(OLIVE),
  birch: tree(BIRCH),
  cherry: tree(CHERRY),
  cypress: tree(CYPRESS),
  laurel: tree(LAUREL),
  photinia: tree(PHOTINIA),
  lavender: leafy(lavender),
  grass: leafy(fountainGrass),
  box: leafy(boxBall),
  daisy: leafy(() => flowers({ h: 48, s: 18, l: 88 }, { h: 45, s: 80, l: 48 }, 'daisy')),
  echinacea: leafy(() => flowers({ h: 328, s: 42, l: 58 }, { h: 20, s: 60, l: 28 }, 'echinacea')),
  cover: leafy(groundCover),
};

const made = new Map<PlantKind, PlantPart[]>();

export function plantParts(kind: PlantKind): PlantPart[] {
  let parts = made.get(kind);
  if (!parts) made.set(kind, (parts = RECIPES[kind]()));
  return parts;
}

/** Trees of the far woods, one entry per shape. */
let distant: PlantPart[] | null = null;
export const distantTrees = (): PlantPart[] =>
  (distant ??= [
    buildFarTree('far1', 12, 4.6, { h: 80, s: 36, l: 34 }),
    buildFarTree('far2', 15, 4.4, { h: 92, s: 32, l: 28 }),
    buildFarTree('far3', 8.5, 4.4, { h: 72, s: 37, l: 38 }),
  ].map((leaves) => ({ geometry: leaves.build(2), far: leaves.build(3), material: foliageMaterial })));
