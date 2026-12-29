import { type BufferGeometry, type Material } from 'three';
import type { Quality } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { getMaterial } from '../../render3d/materials';
import type { PlantKind } from './plantingPlan';
import { foliageMaterial } from './foliageMaterial';
import { boxBall, flowers, fountainGrass, groundCover, lavender } from './plantGeometry';
import { thinLeaves } from './thinLeaves';
import { buildTree, type TreeSpec } from './treeGeometry';

/** Plant kind -> the meshes it is drawn with. Built on first use and shared by every instance. */

export interface PlantPart {
  geometry: BufferGeometry;
  /** Used from a few metres away. */
  far?: BufferGeometry;
  material: (quality: Quality) => Material;
}

const bark = (quality: Quality) =>
  getMaterial(
    {
      ...findMaterial([], 'mat.brick.red')!,
      id: 'site.bark',
      name: 'Bark',
      flatColor: '#6b5a48',
      pbr: { baseColor: '#7a6a58', roughness: 0.95, metalness: 0, textureSet: 'bark_brown_02', tileSize: 1.2 },
    },
    quality,
  );

const tree = (spec: TreeSpec) => (): PlantPart[] => {
  const t = buildTree(spec);
  return [
    { geometry: t.leaves, far: spec.detail < 0.3 ? undefined : thinLeaves(t.leaves, 3), material: foliageMaterial },
    { geometry: t.bark, material: bark },
  ];
};

const leafy = (make: () => BufferGeometry) => (): PlantPart[] => [{ geometry: make(), material: foliageMaterial }];

const MAPLE: TreeSpec = {
  seed: 'maple',
  height: 5.4,
  clear: 1.7,
  radius: 1.75,
  trunk: 0.075,
  stems: 1,
  leaf: { length: 0.125, width: 0.09, perTwig: 29, color: { h: 90, s: 38, l: 30 } },
  detail: 1,
};
const OLIVE: TreeSpec = {
  seed: 'olive',
  height: 3.7,
  clear: 0.9,
  radius: 1.25,
  trunk: 0.05,
  stems: 3,
  leaf: { length: 0.085, width: 0.034, perTwig: 24, color: { h: 84, s: 18, l: 40 } },
  detail: 0.7,
};

const LAUREL: TreeSpec = {
  seed: 'laurel',
  height: 1.25,
  clear: 0.12,
  radius: 0.5,
  trunk: 0.014,
  stems: 5,
  leaf: { length: 0.06, width: 0.032, perTwig: 24, color: { h: 100, s: 31, l: 27 } },
  detail: 0.42,
};
/** Evergreen with coppery young leaves. */
const PHOTINIA: TreeSpec = {
  ...LAUREL,
  seed: 'photinia',
  height: 1.5,
  leaf: { length: 0.065, width: 0.03, perTwig: 22, color: { h: 78, s: 34, l: 30 }, young: { h: 14, s: 48, l: 34 } },
};

const RECIPES: Record<PlantKind, () => PlantPart[]> = {
  maple: tree(MAPLE),
  olive: tree(OLIVE),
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

/** Thin versions of the trees for the skyline. */
let distant: PlantPart[][] | null = null;
export const distantTrees = () =>
  (distant ??= [
    { seed: 'far1', height: 10, clear: 1, radius: 4.4, h: 90, l: 30 },
    { seed: 'far2', height: 13, clear: 0.8, radius: 4.2, h: 98, l: 26 },
    { seed: 'far3', height: 7, clear: 0.2, radius: 4.6, h: 80, l: 33 },
  ].map(({ h, l, ...shape }) =>
    tree({ ...MAPLE, ...shape, trunk: 0.2, detail: 0.24, loose: 0.55, leaf: { length: 0.24, width: 0.24, perTwig: 210, color: { h, s: 30, l } } })(),
  ));
