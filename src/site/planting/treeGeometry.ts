import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { between, seeded, type Random } from '../geometry/random';
import { jitter, LeafBuilder, type LeafColor } from './leafBuilder';

/** Procedural trees: a recursively branching trunk (metric UVs for the bark scan) and a crown of leaves. */

export interface TreeSpec {
  seed: string;
  height: number; // m
  clear: number; // m of bare trunk
  radius: number; // crown radius, m
  trunk: number; // trunk radius, m
  stems: number;
  /** How far leaves stray from their twig, m. */
  loose?: number;
  leaf: { length: number; width: number; perTwig: number; color: LeafColor; /** Colour of new growth at the outside. */ young?: LeafColor };
  /** 1 = every branch and leaf; lower for trees that are only seen from afar. */
  detail: number;
}

export interface TreeGeometry {
  bark: BufferGeometry;
  leaves: BufferGeometry;
}

export function buildTree(spec: TreeSpec): TreeGeometry {
  const r = seeded(spec.seed);
  const bark = new TubeBuilder();
  const leaves = new LeafBuilder();
  const crown = new Vector3(0, spec.clear + (spec.height - spec.clear) * 0.45, 0);
  const crownHalf = (spec.height - spec.clear) * 0.55;
  const loose = spec.loose ?? 0.06;
  const counts = [Math.round(11 * Math.sqrt(spec.detail)) + 2, Math.round(7 * Math.sqrt(spec.detail)) + 1, Math.round(6 * spec.detail)];

  const grow = (start: Vector3, dir: Vector3, length: number, radius: number, level: number) => {
    const steps = level === 0 ? 9 : level === 1 ? 5 : level === 2 ? 3 : 2;
    const path = [start.clone()];
    const d = dir.clone();
    for (let i = 0; i < steps; i++) {
      const wander = level === 0 ? 0.07 : 0.2;
      d.x += between(r, -wander, wander);
      d.z += between(r, -wander, wander);
      d.y += level === 0 ? 0.05 : 0.09; // reach for the light
      d.normalize();
      path.push(path[i].clone().addScaledVector(d, length / steps));
    }
    if (level < 2 || (level === 2 && spec.height > 2) || spec.detail === 1) bark.tube(path, radius, radius * (level === 0 ? 0.35 : 0.4), [9, 6, 4, 3][level]);
    if (level === 3) return void addLeaves(path, r);
    const n = counts[level];
    for (let k = 0; k < n; k++) {
      const first = level === 0 ? spec.clear / spec.height : 0.25;
      const t = first + (1 - first) * ((k + r() * 0.8) / n);
      const at = pointOn(path, t);
      const along = pointOn(path, Math.min(1, t + 0.05)).sub(pointOn(path, Math.max(0, t - 0.05))).normalize();
      // golden-angle spiral keeps branches out of each other's way
      const out = new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), k * 2.4 + between(r, -0.4, 0.4) + level);
      out.addScaledVector(along, -out.dot(along)).normalize();
      const spread = level === 0 ? 1.15 - 0.75 * t : 0.8;
      const next = along.clone().multiplyScalar(Math.cos(spread)).addScaledVector(out, Math.sin(spread)).normalize();
      const shape = level === 0 ? spec.radius * (0.5 + 0.62 * Math.sin(Math.PI * Math.min(1, (t - first) / (1 - first) + 0.18))) : length * between(r, 0.38, 0.55);
      grow(at, next, shape, radius * (level === 0 ? 0.42 * (1.15 - t * 0.6) : 0.5), level + 1);
    }
    if (level > 0) addLeaves(path.slice(-2), r);
  };

  const addLeaves = (path: Vector3[], random: Random) => {
    const n = Math.max(1, Math.round(spec.leaf.perTwig * spec.detail));
    const grown = spec.detail < 1 ? 1 / Math.sqrt(spec.detail) : 1; // fewer but larger leaves
    for (let i = 0; i < n; i++) {
      const at = pointOn(path, random());
      at.x += between(random, -loose, loose);
      at.y += between(random, -loose, loose);
      at.z += between(random, -loose, loose);
      const outward = new Vector3((at.x - crown.x) / spec.radius, (at.y - crown.y) / crownHalf, (at.z - crown.z) / spec.radius);
      const depth = Math.min(1, outward.length());
      const normal = outward.clone().normalize().add(new Vector3(between(random, -0.45, 0.45), between(random, 0, 0.5), between(random, -0.45, 0.45))).normalize();
      const dir = new Vector3(between(random, -1, 1), between(random, -0.7, 0.35), between(random, -1, 1)).addScaledVector(outward, 0.8).normalize();
      // inner and lower leaves sit in the crown's own shade
      const light = (0.55 + 0.45 * depth) * (0.86 + 0.14 * normal.y);
      const s = between(random, 0.75, 1.2) * grown;
      const color = spec.leaf.young && normal.y > 0.35 && depth > 0.8 && random() < 0.6 ? spec.leaf.young : spec.leaf.color;
      leaves.leaf(at, dir, spec.leaf.length * s, spec.leaf.width * s, normal, jitter(color, random, light), between(random, -0.9, 0.9));
    }
  };

  for (let s = 0; s < spec.stems; s++) {
    const a = (s / spec.stems) * Math.PI * 2 + 0.6;
    const lean = spec.stems > 1 ? 0.2 : 0.03;
    const foot = new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(spec.stems > 1 ? spec.trunk * 1.6 : 0);
    foot.y = -0.05;
    grow(foot, new Vector3(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize(), spec.height * between(r, 0.88, 0.96), spec.trunk, 0);
  }
  return { bark: bark.build(), leaves: leaves.build() };
}

function pointOn(path: Vector3[], t: number): Vector3 {
  const f = Math.min(0.9999, Math.max(0, t)) * (path.length - 1);
  const i = Math.floor(f);
  return path[i].clone().lerp(path[i + 1], f - i);
}

class TubeBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private index: number[] = [];

  tube(path: Vector3[], r0: number, r1: number, sides: number): void {
    const start = this.pos.length / 3;
    const u = new Vector3();
    const w = new Vector3();
    const n = new Vector3();
    let along = 0;
    path.forEach((p, i) => {
      if (i) along += p.distanceTo(path[i - 1]);
      const t = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(0, i - 1)]).normalize();
      u.set(1, 0, 0).addScaledVector(t, -t.x);
      if (u.lengthSq() < 0.05) u.set(0, 0, 1).addScaledVector(t, -t.z);
      u.normalize();
      w.crossVectors(t, u);
      let rad = r0 + (r1 - r0) * (i / (path.length - 1));
      if (i === 0 && sides > 8) rad *= 1.35; // root flare
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        n.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
        this.pos.push(p.x + n.x * rad, p.y + n.y * rad, p.z + n.z * rad);
        this.nor.push(n.x, n.y, n.z);
        this.uv.push((s / sides) * Math.max(0.2, 2 * Math.PI * r0), along);
      }
      if (i === 0) return;
      const row = sides + 1;
      const b = start + i * row;
      for (let s = 0; s < sides; s++) this.index.push(b - row + s, b + s, b - row + s + 1, b - row + s + 1, b + s, b + s + 1);
    });
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.index);
    return g;
  }
}
