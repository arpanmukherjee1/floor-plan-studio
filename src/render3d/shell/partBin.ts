import { BufferAttribute, BufferGeometry, Matrix4 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Id } from '../../types/model';
import { shareCorners } from '../materials/shareCorners';
import type { ShellPart, Surface } from './types';

/** Collects geometry by finish, so each wall or door ends up as a handful of meshes instead of dozens. */

export type Vec = readonly [number, number, number];
type UV = readonly [number, number];

/** Loose quads with flat or given normals and metric UVs. */
export class Quads {
  private pos: number[] = [];
  private nor: number[] = [];
  private uvs: number[] = [];

  /** Corners counter-clockwise as seen from outside. */
  quad(a: Vec, b: Vec, c: Vec, d: Vec, uv: readonly [UV, UV, UV, UV], normals?: readonly [Vec, Vec, Vec, Vec]): void {
    // Use the diagonal, so a quad whose first edge has shrunk to a point still gets a normal.
    const n = normals ? undefined : faceNormal(a, b, c, d);
    const p = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...p[i]);
      this.nor.push(...(normals ? normals[i] : n!));
      this.uvs.push(...uv[i]);
    }
  }

  triangle(a: Vec, b: Vec, c: Vec, normal: Vec, uv: (p: Vec) => UV): void {
    for (const p of [a, b, c]) {
      this.pos.push(...p);
      this.nor.push(...normal);
      this.uvs.push(...uv(p));
    }
  }

  get empty(): boolean {
    return this.pos.length === 0;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    return g;
  }
}

function faceNormal(a: Vec, b: Vec, c: Vec, d: Vec): Vec {
  const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
  const n: [number, number, number] = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** Position plus yaw (and optional roll about z) for a piece of an opening. */
export function place(x: number, y: number, z: number, yaw = 0, roll = 0): Matrix4 {
  const m = new Matrix4().makeRotationY(yaw);
  if (roll) m.multiply(new Matrix4().makeRotationZ(roll));
  return m.setPosition(x, y, z);
}

export class PartBin {
  private bins = new Map<string, { materialId: Id; surface?: Surface; castShadow: boolean; list: BufferGeometry[] }>();

  /** Takes ownership of the geometry. */
  add(materialId: Id, geometry: BufferGeometry, at?: Matrix4, opts: { surface?: Surface; castShadow?: boolean } = {}): void {
    const castShadow = opts.castShadow ?? true;
    const key = `${materialId}|${opts.surface}|${castShadow}`;
    let bin = this.bins.get(key);
    if (!bin) this.bins.set(key, (bin = { materialId, surface: opts.surface, castShadow, list: [] }));
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (at) g.applyMatrix4(at);
    bin.list.push(g);
  }

  /** Add everything from another bin, moved as one rigid piece (a door leaf on its hinge). */
  addAll(other: PartBin, at: Matrix4): void {
    for (const b of other.bins.values())
      for (const g of b.list) this.add(b.materialId, g, at, { surface: b.surface, castShadow: b.castShadow });
  }

  parts(): ShellPart[] {
    return [...this.bins.values()].map(({ materialId, surface, castShadow, list }) => ({
      materialId,
      surface,
      castShadow,
      geometry: shareCorners(list.length === 1 ? list[0] : mergeGeometries(list)),
    }));
  }
}
