import { BufferAttribute, BufferGeometry, Color, SRGBColorSpace, Vector3 } from 'three';
import { shareCorners } from '../../render3d/materials/shareCorners';
import { between, type Random } from '../geometry/random';

/**
 * Collects leaves, blades and thin stems into one vertex-coloured geometry (see foliageMaterial).
 * Leaves are real curved shapes, not cut-out pictures, so they hold up close and in photo mode.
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

/** Leaf cross-sections: position along the blade, half width, colour. The last one is the tip. */
const FINE = [
  [0, 0, 0.7],
  [0.32, 0.5, 0.9],
  [0.7, 0.36, 1],
  [1, 0, 1.1],
] as const;
/** From some metres away a kite does. */
const COARSE = [FINE[0], [0.45, 0.5, 0.95], FINE[3]] as const;

interface Leaf {
  at: Vector3;
  dir: Vector3;
  length: number;
  width: number;
  normal: Vector3;
  color: Color;
  roll: number;
  fold: number;
}

export class LeafBuilder {
  /** Position, normal and colour of blades and stems, nine numbers a vertex. */
  private stems: number[] = [];
  private leaves: Leaf[] = [];
  /** Where vertices go: the stems while modelling, one big array while building. */
  private out: { data: number[] | Float32Array; at: number } = { data: this.stems, at: 0 };

  private vertex(p: Vector3, n: Vector3, c: Color, k = 1): void {
    // leaves let light through, so even the shaded side of a plant leans towards the sky
    const y = n.y + 0.5;
    const l = Math.hypot(n.x, y, n.z) || 1;
    const { data, at } = this.out;
    data[at] = p.x;
    data[at + 1] = p.y;
    data[at + 2] = p.z;
    data[at + 3] = n.x / l;
    data[at + 4] = y / l;
    data[at + 5] = n.z / l;
    data[at + 6] = c.r * k;
    data[at + 7] = c.g * k;
    data[at + 8] = c.b * k;
    this.out.at += 9;
  }

  /** Oval leaf from `at` along `dir`. `normal` is what light sees; `roll` turns the blade about its axis. */
  leaf(at: Vector3, dir: Vector3, length: number, width: number, normal: Vector3, color: Color, roll = 0, fold = 0.25): void {
    this.leaves.push({ at: at.clone(), dir: dir.clone(), length, width, normal: normal.clone(), color, roll, fold });
  }

  private draw(l: Leaf, sections: typeof FINE | typeof COARSE, grow: number): void {
    side.crossVectors(l.dir, up.set(0, 1, 0));
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize().applyAxisAngle(l.dir, l.roll);
    up.crossVectors(side, l.dir);
    const length = l.length * grow;
    const width = l.width * grow;
    // edges curl up beside the midrib, the tip hangs
    const point = ([t, half]: readonly [number, number, number], s: number, out: Vector3) =>
      out.copy(l.at).addScaledVector(l.dir, length * t).addScaledVector(side, s * width * half).addScaledVector(up, width * l.fold * half * 2 - length * 0.14 * t * t);
    for (let i = 0; i + 1 < sections.length; i++) {
      const [lo, hi] = [sections[i], sections[i + 1]];
      const [a, b, c, d] = [point(lo, -1, q[0]), point(lo, 1, q[1]), point(hi, 1, q[2]), point(hi, -1, q[3])];
      // one half a little darker: reads as the fold along the midrib
      if (lo[1] > 0) {
        this.vertex(a, l.normal, l.color, lo[2] * 0.9);
        this.vertex(b, l.normal, l.color, lo[2] * 1.06);
        this.vertex(c, l.normal, l.color, hi[2] * 1.06);
      }
      if (hi[1] > 0) {
        this.vertex(a, l.normal, l.color, lo[2] * 0.9);
        this.vertex(c, l.normal, l.color, hi[2] * 1.06);
        this.vertex(d, l.normal, l.color, hi[2] * 0.9);
      }
    }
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

  /** `every` > 1 gives the stand-in for further away: every n-th leaf as a simple kite, enlarged to keep the cover. */
  build(every = 1): BufferGeometry {
    const sections = every > 1 ? COARSE : FINE;
    const drawn = Math.ceil(this.leaves.length / every);
    const data = new Float32Array(this.stems.length + drawn * (sections.length - 2) * 6 * 9);
    data.set(this.stems);
    const modelling = this.out;
    this.out = { data, at: this.stems.length };
    for (let i = 0; i < this.leaves.length; i += every) this.draw(this.leaves[i], sections, Math.sqrt(every));
    this.out = modelling;
    const g = new BufferGeometry();
    ['position', 'normal', 'color'].forEach((name, i) => {
      const own = new Float32Array(data.length / 3); // separate buffers: the path tracer reads them directly
      for (let v = 0, o = i * 3; o < data.length; o += 9) for (let c = 0; c < 3; c++) own[v++] = data[o + c];
      g.setAttribute(name, new BufferAttribute(own, 3));
    });
    return shareCorners(g);
  }
}
