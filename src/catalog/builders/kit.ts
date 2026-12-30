import { BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { metricBoxUV } from '../../render3d/materials/uv';
import { shareCorners } from '../../render3d/materials/shareCorners';
import { hash } from './noise';
import type { P3 } from './shapes';

export interface Placement {
  at?: P3;
  /** Euler XYZ, radians. */
  rot?: P3;
  /** Direction wood grain runs in, in the part's own axes. */
  grain?: 'x' | 'y' | 'z';
}

/** What a builder knows about the item it makes. */
export interface Spec {
  w: number;
  d: number;
  /** Numeric param, or its default. */
  num(key: string, fallback: number): number;
}

/** Not clone(): that first makes a whole new box or tube from scratch, only to overwrite it. */
const plainCopy = (g: BufferGeometry) => new BufferGeometry().copy(g);

export type Builder = (kit: Kit, spec: Spec) => void;

/**
 * Collects the parts of one item. A part goes to a material slot (or a built-in material id, for parts nobody
 * needs to recolour) and gets metric UVs; parts of a slot are merged into one mesh.
 */
export class Kit {
  private readonly slots = new Map<string, BufferGeometry[]>();
  private parts = 0;

  add(slot: string, geometry: BufferGeometry, { at = [0, 0, 0], rot = [0, 0, 0], grain = 'x' }: Placement = {}): this {
    const g = metricBoxUV(geometry.index ? geometry : plainCopy(geometry), [1, 1, 1], grain);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    // start every board at another spot of the texture
    const [du, dv] = [hash(++this.parts) * 3, hash(this.parts + 500) * 3];
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + du, uv.getY(i) + dv);
    g.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(1, 1, 1)));
    const list = this.slots.get(slot);
    if (list) list.push(g);
    else this.slots.set(slot, [g]);
    return this;
  }

  /** The same part at x and -x. */
  pair(slot: string, geometry: BufferGeometry, { at = [0, 0, 0], rot = [0, 0, 0], grain }: Placement = {}): this {
    this.add(slot, geometry, { at, rot, grain });
    return this.add(slot, geometry, { at: [-at[0], at[1], at[2]], rot: [rot[0], -rot[1], -rot[2]], grain });
  }

  /** The same part in all four corners. */
  corners(slot: string, geometry: BufferGeometry, { at = [0, 0, 0], rot = [0, 0, 0], grain }: Placement = {}): this {
    this.pair(slot, geometry, { at, rot, grain });
    return this.pair(slot, geometry, { at: [at[0], at[1], -at[2]], rot: [-rot[0], -rot[1], rot[2]], grain });
  }

  finish(): Map<string, BufferGeometry> {
    return new Map([...this.slots].map(([slot, list]) => [slot, shareCorners(list.length === 1 ? list[0] : mergeGeometries(list))]));
  }
}
