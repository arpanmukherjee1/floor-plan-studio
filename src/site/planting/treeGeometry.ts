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
  bark?: string; // colour; unset = brown scan
  /** 0 = branches spread wide, towards 1 = they follow the trunk (columnar trees). */
  upright?: number;
  leaf: { length: number; width: number; perTwig: number; color: LeafColor; /** Colour of new growth at the outside. */ young?: LeafColor };
  /** 1 = every branch and leaf; lower for shrubs. */
  detail: number;
}

export interface TreeGeometry {
  bark: BufferGeometry;
  leaves: LeafBuilder;
}

export function buildTree(spec: TreeSpec): TreeGeometry {
  const r = seeded(spec.seed);
  const bark = new TubeBuilder();
  const leaves = new LeafBuilder();
  const crown = new Vector3(0, spec.clear + (spec.height - spec.clear) * 0.45, 0);
  const crownHalf = (spec.height - spec.clear) * 0.55;
  const loose = 0.07;
  const upright = spec.upright ?? 0;
  const counts = [Math.round(11 * Math.sqrt(spec.detail)) + 2, Math.round(7 * Math.sqrt(spec.detail)) + 1, Math.round(6 * spec.detail)];

  const grow = (start: Vector3, dir: Vector3, length: number, radius: number, level: number) => {
    const steps = level === 0 ? 9 : level === 1 ? 5 : level === 2 ? 3 : 2;
    const path = [start.clone()];
    const d = dir.clone();
    for (let i = 0; i < steps; i++) {
      const wander = (level === 0 ? 0.07 : 0.2) * (1 - upright);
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
      const spread = (level === 0 ? 1.15 - 0.75 * t : 0.8) * (1 - 0.65 * upright);
      const next = along.clone().multiplyScalar(Math.cos(spread)).addScaledVector(out, Math.sin(spread)).normalize();
      const shape = level === 0 ? spec.radius * (0.5 + 0.62 * Math.sin(Math.PI * Math.min(1, (t - first) / (1 - first) + 0.18))) : length * between(r, 0.38, 0.55);
      grow(at, next, shape, radius * (level === 0 ? 0.42 * (1.15 - t * 0.6) : 0.5), level + 1);
    }
    if (level > 0) addLeaves(path.slice(-2), r);
  };

  const pale = Math.min(1, Math.max(0, (spec.leaf.color.l - 55) / 30)); // blossom scatters light, so its shade stays pale
  const addLeaves = (path: Vector3[], random: Random) => {
    const n = Math.max(1, Math.round(spec.leaf.perTwig * spec.detail));
    // every twig has its own tone, which breaks the crown into clumps of light and shade
    const tone = between(random, 0.82, 1.14);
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
      const shade = (0.55 + 0.45 * depth) * (0.86 + 0.14 * normal.y) * tone;
      const light = shade + (1 - shade) * 0.8 * pale;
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
  return { bark: bark.build(), leaves };
}

function pointOn(path: Vector3[], t: number): Vector3 {
  const f = Math.min(0.9999, Math.max(0, t)) * (path.length - 1);
  const i = Math.floor(f);
  return path[i].clone().lerp(path[i + 1], f - i);
}

/**
 * Tree of the far woods, crown down to the undergrowth: leaves on the skin of a heap of round lobes,
 * with no branches because nobody can see them from there.
 */
export function buildFarTree(seed: string, height: number, radius: number, color: LeafColor): LeafBuilder {
  const r = seeded(seed);
  const b = new LeafBuilder();
  const lobes = Array.from({ length: 16 }, (_, i) => {
    const t = (i + r()) / 16; // 0 at the foot, 1 at the top
    const a = i * 2.4 + r();
    const reach = radius * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.72)) * between(r, 0.35, 0.7);
    return { at: new Vector3(Math.cos(a) * reach, height * (0.1 + 0.76 * t), Math.sin(a) * reach), size: radius * between(r, 0.34, 0.52) * (1.1 - 0.45 * t) };
  });
  for (const { at, size } of lobes)
    for (let i = 0; i < 80; i++) {
      const y = 1 - 1.7 * r();
      const a = r() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - y * y));
      const n = new Vector3(Math.cos(a) * s, y, Math.sin(a) * s);
      const p = at.clone().addScaledVector(n, size * between(r, 0.8, 1.05));
      const dir = new Vector3(between(r, -1, 1), between(r, -0.6, 0.6), between(r, -1, 1)).addScaledVector(n, 0.5).normalize();
      const light = (0.74 + 0.22 * n.y) * (0.76 + 0.34 * (p.y / height)) * between(r, 0.85, 1.15);
      const lit = n.clone().add(new Vector3(p.x / radius, 0.2, p.z / radius)).normalize();
      b.leaf(p, dir, size * between(r, 0.32, 0.5), size * 0.34, lit, jitter(color, r, light), r() * 3);
    }
  return b;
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
