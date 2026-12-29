import { BufferAttribute, BufferGeometry } from 'three';
import type { CustomPart, Vec3 } from '../types/model';
import { catmullClark, type Cage } from '../geometry/subdivide';
import { bounds, cageOf } from './geometry/cage';
import { deformPoint, isDeformed, sliceByHeight } from './geometry/deform';
import { filletPolyline, smoothProfile } from './geometry/profile';
import {
  boxSurface, cylinderSurface, extrudeSurface, heldBoxCage, latheSurface, sphereSurface, torusSurface, turnedCage,
} from './geometry/shapes';
import type { Surface } from './geometry/surface';
import { wrinkled } from './geometry/wrinkle';
import { smoothNormals, triangulate, type Axis } from './geometry/triangulate';

/**
 * CustomPart -> geometry, centred on the part's origin, UVs in metres. Pure.
 *
 *   shape -> polygons -> (Catmull-Clark) -> wrinkles -> triangles + UVs -> taper/twist/bend -> normals
 *
 * What `bevel` and `subdivision` mean depends on the shape:
 *  - box, cylinder, cone: bevel = rounded edge radius. With subdivision the cage is held `bevel`
 *    away from its edges, so a small bevel gives a firm shape and 0 gives a blob.
 *  - lathe, extrude: subdivision = smoothness of the profile curve, bevel = rounded edges.
 *  - mesh: subdivision of the cage; creased edges stay sharp. No bevel.
 */

export type PartShapeInput = Pick<
  CustomPart,
  'shape' | 'size' | 'bevel' | 'subdivision' | 'taper' | 'twist' | 'bend' | 'profile' | 'mesh' | 'wrinkle' | 'texture'
>;

/** `seed` varies what should differ between parts: the start in a wood texture (`uvOffset`) and the wrinkles. */
export function buildPart(part: PartShapeInput, uvOffset: readonly [number, number] = [0, 0], seed = 1): BufferGeometry {
  const { size } = part;
  let surface = shapeSurface(part);
  if (part.wrinkle && part.subdivision) surface = wrinkled(surface, part.wrinkle, seed);
  const sides = [size.x, size.y, size.z];
  let tris = triangulate(surface, sides.indexOf(Math.max(...sides)) as Axis);
  if (isDeformed(part)) {
    const turn = Math.max(Math.abs(part.twist), Math.abs(part.bend));
    if (turn > 0.01) tris = sliceByHeight(tris, size.y, Math.min(32, Math.max(8, Math.ceil(turn * 10))));
    const p = tris.positions;
    for (let i = 0; i < p.length; i += 3) [p[i], p[i + 1], p[i + 2]] = deformPoint([p[i], p[i + 1], p[i + 2]], part);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(tris.positions), 3));
  g.setAttribute('normal', new BufferAttribute(smoothNormals(tris.positions, surface.smoothAngle), 3));
  g.setAttribute('uv', new BufferAttribute(placeTexture(tris.uvs, uvOffset, part.texture), 2));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Metric UVs through the part's own texture placement. Scale 2 = the picture is twice as large. */
function placeTexture(uvs: number[], offset: readonly [number, number], t: PartShapeInput['texture']): Float32Array {
  const { scale, rotation, x, y } = t ?? { scale: 1, rotation: 0, x: 0, y: 0 };
  const c = Math.cos(rotation) / scale, s = Math.sin(rotation) / scale;
  const out = new Float32Array(uvs.length);
  for (let i = 0; i < uvs.length; i += 2) {
    const u = uvs[i] - x, v = uvs[i + 1] - y;
    out[i] = u * c + v * s + offset[0];
    out[i + 1] = v * c - u * s + offset[1];
  }
  return out;
}

/** Shapes that can be open sheets and need both sides drawn. */
export const isSheet = (part: Pick<CustomPart, 'shape'>) => part.shape === 'mesh' || part.shape === 'lathe';

function shapeSurface(part: PartShapeInput): Surface {
  const { shape, size, bevel, subdivision } = part;
  switch (shape) {
    case 'lathe': {
      const curve = smoothProfile(part.profile ?? DEFAULT_LATHE, subdivision, false);
      const line = curve.map((p) => ({ x: (p.x * size.x) / 2, y: (p.y - 0.5) * size.y }));
      return latheSurface(filletPolyline(line, bevel, false), { squash: size.z / size.x, along: size.y >= size.x });
    }
    case 'extrude': {
      const curve = smoothProfile(part.profile ?? DEFAULT_OUTLINE, subdivision, true);
      return extrudeSurface(curve.map((p) => ({ x: (p.x - 0.5) * size.x, y: (p.y - 0.5) * size.y })), size.z, bevel);
    }
    case 'mesh': {
      const { creases, ...cage } = cageOf(part);
      if (!subdivision) return { ...cage, smoothAngle: 40 };
      return { ...catmullClark(cage, subdivision, creases), smoothAngle: 50 };
    }
  }
  if (subdivision > 0) return { ...fit(catmullClark(basicCage(part), subdivision), size), smoothAngle: 60 };
  switch (shape) {
    case 'box': return boxSurface(size, bevel);
    case 'cylinder': return cylinderSurface(size, bevel);
    case 'cone': return cylinderSurface(size, bevel, 0);
    case 'sphere': return sphereSurface(size);
    case 'torus': return torusSurface(size);
  }
}

/** The low-poly cage of a basic shape, also the starting point for "edit mesh". Metres. */
export function basicCage({ shape, size, bevel }: PartShapeInput): Cage {
  const r = size.x / 2, h = size.y / 2, squash = size.z / size.x;
  const hold = bevel > 0 ? Math.min(bevel, r * 0.9, h * 0.9) : 0;
  const near = hold > 0 ? [hold] : [];
  switch (shape) {
    case 'cylinder': {
      const line = [
        ...near.map((k) => ({ x: r - k, y: -h })), { x: r, y: -h }, ...near.map((k) => ({ x: r, y: k - h })),
        ...near.map((k) => ({ x: r, y: h - k })), { x: r, y: h }, ...near.map((k) => ({ x: r - k, y: h })),
      ];
      return turnedCage(line, 12, squash);
    }
    case 'cone':
      return turnedCage([...near.map((k) => ({ x: r - k, y: -h })), { x: r, y: -h }, { x: r / 2, y: 0 }, { x: 0, y: h }], 12, squash);
    case 'sphere': {
      const profile = Array.from({ length: 7 }, (_, i) => (i / 6 - 0.5) * Math.PI);
      return turnedCage(profile.map((a, i) => ({ x: i % 6 ? Math.cos(a) * r : 0, y: Math.sin(a) * h })), 12, squash);
    }
    case 'torus': {
      const tube = Math.min(h, r / 2);
      const profile = Array.from({ length: 8 }, (_, i) => (i / 8) * 2 * Math.PI);
      return turnedCage(profile.map((a) => ({ x: r - tube + Math.cos(a) * tube, y: Math.sin(a) * h })), 16, squash, true);
    }
    default:
      return heldBoxCage(size, hold);
  }
}

/** Subdivision shrinks a cage; stretch the result back so `size` stays the true outer size. */
function fit(cage: Cage, size: Vec3): Cage {
  const { min, max } = bounds(cage.positions);
  const want = [size.x, size.y, size.z];
  const k = want.map((s, c) => s / (max[c] - min[c] || 1));
  return { faces: cage.faces, positions: cage.positions.map((v, i) => (v - (max[i % 3] + min[i % 3]) / 2) * k[i % 3]) };
}

const DEFAULT_LATHE = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const DEFAULT_OUTLINE = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
