import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import type { P3 } from './shapes';

/** Many plain boxes in one geometry, for things made of hundreds of simple parts (racking, nets, seats). */

const FACES: [number, number, number, number][] = [
  [1, 3, 7, 5], [2, 0, 4, 6], // +x, -x
  [2, 6, 7, 3], [0, 1, 5, 4], // +y, -y
  [4, 5, 7, 6], [1, 0, 2, 3], // +z, -z
];

export class Bars {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];

  /** Box with sharp edges, given its centre and size. `skip` leaves out faces nobody sees: x X y Y z Z. */
  box([x, y, z]: P3, [w, h, d]: P3, skip = ''): this {
    const c = Array.from({ length: 8 }, (_, i) => new Vector3(x + (i & 1 ? w : -w) / 2, y + (i & 2 ? h : -h) / 2, z + (i & 4 ? d : -d) / 2));
    this.hull(c, skip);
    return this;
  }

  /** Square bar between two points. */
  bar(a: P3, b: P3, thick: number, thin = thick): this {
    const [p, q] = [new Vector3(...a), new Vector3(...b)];
    const dir = q.clone().sub(p).normalize();
    const side = Math.abs(dir.y) > 0.99 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0).cross(dir).normalize();
    const up = dir.clone().cross(side);
    const corner = (at: Vector3, s: number, u: number) => at.clone().addScaledVector(side, (s * thin) / 2).addScaledVector(up, (u * thick) / 2);
    this.hull([p, q].flatMap((at) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([s, u]) => corner(at, s, u))), 'zZ');
    return this;
  }

  /** Flat four-sided face, corners counter-clockwise seen from the front. */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3): this {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
    }
    return this;
  }

  private hull(c: Vector3[], skip: string): void {
    FACES.forEach((f, i) => {
      if (!skip.includes('XxYyZz'[i])) this.quad(c[f[0]], c[f[1]], c[f[2]], c[f[3]]);
    });
  }

  get empty(): boolean {
    return !this.pos.length;
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    return g;
  }
}
