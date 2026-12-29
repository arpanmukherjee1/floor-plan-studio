import type { CustomPart, Vec3 } from '../../types/model';
import { edgeKey, type Cage } from '../../geometry/subdivide';

/**
 * Editable mesh cages (shape 'mesh').
 *
 * Storage: positions are normalised to -0.5..0.5 of `part.size`. A face with only TWO vertices is not
 * a face but a crease: that edge stays sharp under subdivision. Editing works on `EditCage`, which is
 * in metres and has the creases pulled out; use cageOf / withCage to go back and forth.
 */

export interface EditCage extends Cage {
  creases: Set<string>; // edgeKey(a, b)
}

export type StoredMesh = NonNullable<CustomPart['mesh']>;

export function cageOf(part: Pick<CustomPart, 'mesh' | 'size'>): EditCage {
  const { positions = [], faces = [] } = part.mesh ?? {};
  const s = [part.size.x, part.size.y, part.size.z];
  return {
    positions: positions.map((v, i) => v * s[i % 3]),
    faces: faces.filter((f) => f.length > 2),
    creases: new Set(faces.filter((f) => f.length === 2).map(([a, b]) => edgeKey(a, b))),
  };
}

export function bounds(positions: ArrayLike<number>): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3], positions[i]);
    max[i % 3] = Math.max(max[i % 3], positions[i]);
  }
  return { min, max };
}

/** Normalise a metric cage. `center` is where its middle was, to be added to the part position. */
export function storeCage(cage: Cage & { creases?: Set<string> }): { mesh: StoredMesh; size: Vec3; center: Vec3 } {
  const { min, max } = bounds(cage.positions);
  const size = max.map((m, i) => Math.max(m - min[i], 0.001));
  const mid = max.map((m, i) => (m + min[i]) / 2);
  const creases = [...(cage.creases ?? [])].map((k) => k.split('_').map(Number));
  return {
    mesh: {
      positions: cage.positions.map((v, i) => round((v - mid[i % 3]) / size[i % 3])),
      faces: [...cage.faces.map((f) => [...f]), ...creases],
    },
    size: { x: size[0], y: size[1], z: size[2] },
    center: { x: mid[0], y: mid[1], z: mid[2] },
  };
}

const round = (v: number) => Math.round(v * 1e6) / 1e6;

/** Part with an edited cage; everything that didn't move stays exactly where it was in the object. */
export function withCage(part: CustomPart, cage: EditCage): CustomPart {
  const { mesh, size, center } = storeCage(cage);
  const c = rotateEuler([center.x, center.y, center.z], part.rotation);
  return {
    ...part,
    shape: 'mesh',
    mesh,
    size,
    position: { x: part.position.x + c[0], y: part.position.y + c[1], z: part.position.z + c[2] },
  };
}

/** Same convention as three's Euler 'XYZ'. */
export function rotateEuler([x, y, z]: number[], r: Vec3): number[] {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(r.x), Math.sin(r.x), Math.cos(r.y), Math.sin(r.y), Math.cos(r.z), Math.sin(r.z)];
  [x, y] = [x * cz - y * sz, x * sz + y * cz];
  [x, z] = [x * cy + z * sy, -x * sy + z * cy];
  [y, z] = [y * cx - z * sx, y * sx + z * cx];
  return [x, y, z];
}

/** Drop vertices no face uses. */
export function compact(cage: EditCage): EditCage {
  const used = [...new Set(cage.faces.flat())].sort((a, b) => a - b);
  const to = new Map(used.map((v, i) => [v, i]));
  const creases = [...cage.creases].map((k) => k.split('_').map((v) => to.get(Number(v))));
  const edges = new Set(cage.faces.flatMap((f) => f.map((v, i) => edgeKey(to.get(v)!, to.get(f[(i + 1) % f.length])!))));
  return {
    positions: used.flatMap((v) => cage.positions.slice(v * 3, v * 3 + 3)),
    faces: cage.faces.map((f) => f.map((v) => to.get(v)!)),
    creases: new Set(creases.filter((e) => e.every((v) => v !== undefined)).map(([a, b]) => edgeKey(a!, b!)).filter((k) => edges.has(k))),
  };
}
