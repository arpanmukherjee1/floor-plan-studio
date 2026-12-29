import type { CustomPart, Id, PartShape, Vec2, Vec3 } from '../../types/model';
import type { Cage } from '../../geometry/subdivide';
import { newId } from '../../lib/id';
import { storeCage } from '../geometry/cage';
import { cushionCage, roundedRectPath, tubeCage } from '../geometry/cageShapes';
import { encodeProfile, roundedRect } from '../geometry/profile';

/** Creating parts: `makePart` / `meshPart` for code (templates), `PRESETS` for the "Add part" menu. */

type Triple = [number, number, number];
const v3 = ([x, y, z]: Triple): Vec3 => ({ x, y, z });

export interface PartInput {
  name: string;
  mat: Id;
  at?: Triple;
  rot?: Triple;
  bevel?: number;
  sub?: number;
  taper?: number;
  twist?: number;
  bend?: number;
  profile?: Vec2[];
  wrinkle?: number;
  group?: string;
}

export function makePart(shape: PartShape, size: Triple, o: PartInput): CustomPart {
  return {
    id: newId(),
    name: o.name,
    shape,
    size: v3(size),
    position: v3(o.at ?? [0, size[1] / 2, 0]),
    rotation: v3(o.rot ?? [0, 0, 0]),
    materialId: o.mat,
    bevel: o.bevel ?? 0,
    subdivision: o.sub ?? 0,
    taper: o.taper ?? 0,
    twist: o.twist ?? 0,
    bend: o.bend ?? 0,
    ...(o.profile && { profile: o.profile }),
    ...(o.wrinkle && { wrinkle: o.wrinkle }),
    ...(o.group && { group: o.group }),
  };
}

/** Cage given in object space around `at` (default: the object origin). */
export function meshPart(cage: Cage & { creases?: Set<string> }, o: PartInput): CustomPart {
  const { mesh, size, center } = storeCage(cage);
  const at = o.at ?? [0, 0, 0];
  const part = makePart('mesh', [size.x, size.y, size.z], { sub: 2, ...o, at: [at[0] + center.x, at[1] + center.y, at[2] + center.z] });
  return { ...part, mesh };
}

const VASE: Vec2[] = encodeProfile([
  { x: 0, y: 0, corner: true }, { x: 0.55, y: 0, corner: true }, { x: 0.95, y: 0.35, corner: false }, { x: 0.9, y: 0.6, corner: false },
  { x: 0.4, y: 0.86, corner: false }, { x: 0.5, y: 1, corner: true }, { x: 0.44, y: 1, corner: true }, { x: 0.34, y: 0.86, corner: false },
  { x: 0.8, y: 0.55, corner: false }, { x: 0.5, y: 0.06, corner: true }, { x: 0, y: 0.05, corner: false },
]);

/** Silhouette of a turned furniture leg: tapered foot, two rings and a square-shouldered top. */
export const TURNED_LEG: Vec2[] = encodeProfile([
  { x: 0, y: 0, corner: true }, { x: 0.36, y: 0, corner: true }, { x: 0.42, y: 0.02, corner: false }, { x: 0.6, y: 0.4, corner: false }, { x: 0.72, y: 0.62, corner: false },
  { x: 0.56, y: 0.7, corner: true }, { x: 0.86, y: 0.72, corner: false }, { x: 0.86, y: 0.745, corner: false }, { x: 0.56, y: 0.765, corner: true }, { x: 0.7, y: 0.8, corner: false },
  { x: 0.92, y: 0.86, corner: false }, { x: 1, y: 0.9, corner: true }, { x: 1, y: 1, corner: true }, { x: 0, y: 1, corner: true },
]);
/** Thin drum, open at both ends. */
export const SHADE: Vec2[] = encodeProfile([
  { x: 1, y: 0, corner: true }, { x: 0.8, y: 1, corner: true }, { x: 0.79, y: 1, corner: true }, { x: 0.985, y: 0, corner: true },
]);
/** Shelf bracket seen from the side: a wall plate and an arm joined by a curved brace. */
const BRACKET: Vec2[] = encodeProfile([
  { x: 0, y: 0, corner: true }, { x: 0.1, y: 0, corner: true }, { x: 0.12, y: 0.12, corner: false }, { x: 0.3, y: 0.56, corner: false }, { x: 0.75, y: 0.84, corner: false },
  { x: 1, y: 0.88, corner: true }, { x: 1, y: 1, corner: true }, { x: 0, y: 1, corner: true },
]);

export const bracket = (mat: Id): CustomPart =>
  makePart('extrude', [0.2, 0.18, 0.022], { name: 'Bracket', mat, rot: [0, -Math.PI / 2, 0], sub: 2, bevel: 0.002, profile: BRACKET });

export type PresetId =
  | 'box' | 'cylinder' | 'cone' | 'sphere' | 'torus' | 'lathe' | 'leg' | 'extrude' | 'cushion' | 'pillow' | 'frame' | 'bracket' | 'shade' | 'bulb';

/** Everything the "Add part" menu offers. New parts stand on the floor at the origin. `mat` = the finish it needs. */
export const PRESETS: { id: PresetId; label: string; mat?: Id; make: (mat: Id) => CustomPart }[] = [
  { id: 'box', label: 'Box', make: (mat) => makePart('box', [0.4, 0.4, 0.4], { name: 'Box', mat, bevel: 0.005 }) },
  { id: 'cylinder', label: 'Cylinder', make: (mat) => makePart('cylinder', [0.3, 0.4, 0.3], { name: 'Cylinder', mat, bevel: 0.005 }) },
  { id: 'cone', label: 'Cone', make: (mat) => makePart('cone', [0.3, 0.4, 0.3], { name: 'Cone', mat }) },
  { id: 'sphere', label: 'Sphere', make: (mat) => makePart('sphere', [0.3, 0.3, 0.3], { name: 'Sphere', mat }) },
  { id: 'torus', label: 'Ring', make: (mat) => makePart('torus', [0.4, 0.05, 0.4], { name: 'Ring', mat }) },
  { id: 'lathe', label: 'Turned', make: (mat) => makePart('lathe', [0.24, 0.34, 0.24], { name: 'Turned', mat, sub: 2, bevel: 0.002, profile: VASE }) },
  { id: 'leg', label: 'Turned leg', make: (mat) => makePart('lathe', [0.05, 0.42, 0.05], { name: 'Leg', mat, sub: 2, bevel: 0.0015, profile: TURNED_LEG }) },
  { id: 'extrude', label: 'Outline', make: (mat) => makePart('extrude', [0.5, 0.4, 0.03], { name: 'Outline', mat, bevel: 0.004, profile: roundedRect(0.5, 0.4, 0.08, 3) }) },
  { id: 'cushion', label: 'Cushion', make: (mat) => meshPart(cushionCage({ w: 0.6, h: 0.15, d: 0.6, crown: 0.45 }), { name: 'Cushion', mat, wrinkle: 0.003, at: [0, 0.075, 0] }) },
  { id: 'pillow', label: 'Pillow', make: (mat) => meshPart(cushionCage({ w: 0.48, h: 0.16, d: 0.48, crown: 0.94, waist: 0.07 }), { name: 'Pillow', mat, wrinkle: 0.005, at: [0, 0.08, 0] }) },
  { id: 'frame', label: 'Bar loop', make: (mat) => meshPart(tubeCage(roundedRectPath(0.5, 0.5, 0.06), 0.01, true), { name: 'Bar loop', mat, at: [0, 0.01, 0] }) },
  { id: 'bracket', label: 'Bracket', make: bracket },
  { id: 'shade', label: 'Lampshade', mat: 'mat.fixed.lampshade', make: (mat) => makePart('lathe', [0.36, 0.24, 0.36], { name: 'Shade', mat, profile: SHADE }) },
  { id: 'bulb', label: 'Bulb', mat: 'mat.fixed.bulb', make: (mat) => makePart('sphere', [0.065, 0.08, 0.065], { name: 'Bulb', mat }) },
];
