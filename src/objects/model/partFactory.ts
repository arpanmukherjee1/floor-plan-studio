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

export type PresetId = 'box' | 'cylinder' | 'cone' | 'sphere' | 'torus' | 'lathe' | 'extrude' | 'cushion' | 'pillow' | 'frame';

/** Everything the "Add part" menu offers. New parts stand on the floor at the origin. */
export const PRESETS: { id: PresetId; label: string; make: (mat: Id) => CustomPart }[] = [
  { id: 'box', label: 'Box', make: (mat) => makePart('box', [0.4, 0.4, 0.4], { name: 'Box', mat, bevel: 0.005 }) },
  { id: 'cylinder', label: 'Cylinder', make: (mat) => makePart('cylinder', [0.3, 0.4, 0.3], { name: 'Cylinder', mat, bevel: 0.005 }) },
  { id: 'cone', label: 'Cone', make: (mat) => makePart('cone', [0.3, 0.4, 0.3], { name: 'Cone', mat }) },
  { id: 'sphere', label: 'Sphere', make: (mat) => makePart('sphere', [0.3, 0.3, 0.3], { name: 'Sphere', mat }) },
  { id: 'torus', label: 'Ring', make: (mat) => makePart('torus', [0.4, 0.05, 0.4], { name: 'Ring', mat }) },
  { id: 'lathe', label: 'Turned', make: (mat) => makePart('lathe', [0.24, 0.34, 0.24], { name: 'Turned', mat, sub: 2, bevel: 0.002, profile: VASE }) },
  { id: 'extrude', label: 'Outline', make: (mat) => makePart('extrude', [0.5, 0.4, 0.03], { name: 'Outline', mat, bevel: 0.004, profile: roundedRect(0.5, 0.4, 0.08, 3) }) },
  { id: 'cushion', label: 'Cushion', make: (mat) => meshPart(cushionCage({ w: 0.6, h: 0.15, d: 0.6, crown: 0.4 }), { name: 'Cushion', mat, at: [0, 0.075, 0] }) },
  { id: 'pillow', label: 'Pillow', make: (mat) => meshPart(cushionCage({ w: 0.48, h: 0.16, d: 0.48, crown: 0.94, waist: 0.07 }), { name: 'Pillow', mat, at: [0, 0.08, 0] }) },
  { id: 'frame', label: 'Bar loop', make: (mat) => meshPart(tubeCage(roundedRectPath(0.5, 0.5, 0.06), 0.01, true), { name: 'Bar loop', mat, at: [0, 0.01, 0] }) },
];
