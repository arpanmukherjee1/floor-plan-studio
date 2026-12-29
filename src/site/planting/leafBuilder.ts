import { BufferAttribute, BufferGeometry, Color, SRGBColorSpace, Vector3 } from 'three';
import { between, type Random } from '../geometry/random';

/**
 * Collects leaves, blades and thin stems into one vertex-coloured geometry (see foliageMaterial).
 * Leaves are real folded shapes, not cut-out pictures, so they hold up close and in photo mode.
 */

const side = new Vector3();
const up = new Vector3();
const q = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];

export interface LeafColor {
  h: number; // degrees
  s: number; // percent
  l: number; // percent
}

export const jitter = (c: LeafColor, r: Random, light = 1): Color =>
  new Color().setHSL(
    (((c.h + between(r, -5, 5) + 360) % 360) / 360),
    Math.min(1, Math.max(0, (c.s + between(r, -6, 6)) / 100)),
    Math.min(0.95, Math.max(0.02, ((c.l + between(r, -3, 3)) / 100) * light)),
    SRGBColorSpace,
  );

export class LeafBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];

  private vertex(p: Vector3, n: Vector3, c: Color, k = 1): void {
    this.pos.push(p.x, p.y, p.z);
    // leaves let light through, so even the shaded side of a plant leans towards the sky
    const y = n.y + 0.5;
    const l = Math.hypot(n.x, y, n.z) || 1;
    this.nor.push(n.x / l, y / l, n.z / l);
    this.col.push(c.r * k, c.g * k, c.b * k);
  }

  /** Pointed leaf from `at` along `dir`. `normal` is what light sees; `roll` turns the blade about its axis. */
  leaf(at: Vector3, dir: Vector3, length: number, width: number, normal: Vector3, color: Color, roll = 0, fold = 0.25): void {
    side.crossVectors(dir, up.set(0, 1, 0));
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize().applyAxisAngle(dir, roll);
    up.crossVectors(side, dir);
    const [base, left, tip, right] = q;
    base.copy(at);
    tip.copy(at).addScaledVector(dir, length).addScaledVector(up, -length * 0.12);
    left.copy(at).addScaledVector(dir, length * 0.45).addScaledVector(side, -width / 2).addScaledVector(up, width * fold);
    right.copy(at).addScaledVector(dir, length * 0.45).addScaledVector(side, width / 2).addScaledVector(up, width * fold);
    this.vertex(base, normal, color, 0.72);
    this.vertex(tip, normal, color, 1.1);
    this.vertex(left, normal, color, 0.92);
    this.vertex(base, normal, color, 0.72);
    this.vertex(right, normal, color, 1);
    this.vertex(tip, normal, color, 1.1);
  }

  /** Tapering ribbon through `points`, widest at the root. */
  blade(points: Vector3[], width: number, normal: Vector3, root: Color, tip: Color, endWidth = 0): void {
    const n = points.length - 1;
    const dir = new Vector3().subVectors(points[n], points[0]).setY(0);
    const across = new Vector3(-dir.z, 0, dir.x);
    if (across.lengthSq() < 1e-8) across.set(1, 0, 0);
    across.normalize();
    const c0 = new Color();
    const c1 = new Color();
    const corner = (i: number, s: number, out: Vector3) =>
      out.copy(points[i]).addScaledVector(across, (s * (width + (endWidth - width) * (i / n) ** 1.6)) / 2);
    for (let i = 0; i < n; i++) {
      c0.copy(root).lerp(tip, i / n);
      c1.copy(root).lerp(tip, (i + 1) / n);
      const [a, b, c, d] = [corner(i, -1, q[0]), corner(i, 1, q[1]), corner(i + 1, 1, q[2]), corner(i + 1, -1, q[3])];
      this.vertex(a, normal, c0);
      this.vertex(b, normal, c0);
      this.vertex(c, normal, c1);
      if (i === n - 1 && endWidth === 0) continue;
      this.vertex(a, normal, c0);
      this.vertex(c, normal, c1);
      this.vertex(d, normal, c1);
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    return g;
  }
}
