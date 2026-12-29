/**
 * Shared polygon types for the object geometry pipeline (see ../buildPart.ts).
 * Everything is in metres, centred on the part's own origin.
 */

export interface Surface {
  positions: number[]; // xyz…
  faces: number[][]; // CCW loops
  /** Metric texture coordinates per face corner (u0,v0,u1,v1…). Missing = box projection. */
  uvs?: number[][];
  /** Neighbouring faces meeting at a smaller angle than this (degrees) are shaded smooth. */
  smoothAngle: number;
}

/** Unshared triangles: 9 position and 6 uv numbers each. */
export interface Triangles {
  positions: number[];
  uvs: number[];
}

/** Collects vertices, merging the ones that land on the same spot. */
export class VertexPool {
  positions: number[] = [];
  private ids = new Map<string, number>();

  add(x: number, y: number, z: number): number {
    const key = pointKey(x, y, z);
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.positions.push(x, y, z) / 3 - 1;
      this.ids.set(key, id);
    }
    return id;
  }
}

const q = (v: number) => Math.round(v * 1e5);
export const pointKey = (x: number, y: number, z: number): string => `${q(x)},${q(y)},${q(z)}`;

/** Drops repeated neighbours from a loop; returns null when nothing with an area is left. */
export function cleanLoop(loop: number[], uv?: number[]): { loop: number[]; uv?: number[] } | null {
  const keep = loop.map((v, i) => v !== loop[(i + 1) % loop.length]);
  const out = loop.filter((_, i) => keep[i]);
  if (out.length < 3) return null;
  return { loop: out, uv: uv?.filter((_, i) => keep[i >> 1]) };
}
