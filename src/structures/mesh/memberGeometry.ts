import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { StructuralMember } from '../../types/model';

/** Turns members into triangles: rolled sections, posts, trusses. Many members of one material share one geometry. */

export interface MemberMesh {
  geometry: BufferGeometry;
  /** Which member the triangle belongs to. */
  memberAt: (face: number) => StructuralMember | undefined;
}

const THIN = 0.045; // flange and web thickness as a share of the section depth

/** Axes of a member: along it, across its width and along its depth. */
export function memberAxes(m: Pick<StructuralMember, 'from' | 'to' | 'rotation'>): { dir: Vector3; width: Vector3; depth: Vector3; length: number } {
  const dir = new Vector3(m.to.x - m.from.x, m.to.y - m.from.y, m.to.z - m.from.z);
  const length = dir.length() || 1e-6;
  dir.divideScalar(length);
  const [c, s] = [Math.cos(m.rotation ?? 0), Math.sin(m.rotation ?? 0)];
  if (Math.hypot(dir.x, dir.z) < 1e-3) return { dir, length, width: new Vector3(c, 0, s), depth: new Vector3(-s, 0, c) };
  const side = new Vector3(0, 1, 0).cross(dir).negate().normalize();
  const up = side.clone().cross(dir);
  return { dir, length, width: side.clone().multiplyScalar(c).addScaledVector(up, s), depth: up.multiplyScalar(c).addScaledVector(side, -s) };
}

class Mesher {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];

  /** Metric UVs for everything added since the last call: U along the member, so wood grain follows it. */
  unwrap(dir: Vector3, width: Vector3, depth: Vector3): void {
    const p = new Vector3();
    const n = new Vector3();
    for (let i = this.uv.length / 2; i < this.pos.length / 3; i++) {
      p.fromArray(this.pos, i * 3);
      n.fromArray(this.nor, i * 3);
      const end = Math.abs(n.dot(dir)) > 0.7;
      this.uv.push(p.dot(end ? depth : dir), p.dot(end || Math.abs(n.dot(depth)) > 0.5 ? width : depth));
    }
  }

  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, n?: [Vector3, Vector3]): void {
    const flat = n ?? (() => { const f = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); return [f, f]; })();
    for (const [p, q] of [[a, 0], [b, 1], [c, 1], [a, 0], [c, 1], [d, 0]] as [Vector3, 0 | 1][]) {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(flat[q].x, flat[q].y, flat[q].z);
    }
  }

  /** Box between two points. u and v are half its width and depth; ends are left open when nobody sees them. */
  box(a: Vector3, b: Vector3, u: Vector3, v: Vector3, ends = true): void {
    const ring = (p: Vector3) => [p.clone().sub(u).sub(v), p.clone().add(u).sub(v), p.clone().add(u).add(v), p.clone().sub(u).add(v)];
    const [p, q] = [ring(a), ring(b)];
    // the ring must turn the right way round whichever side the axes point to
    const right = u.clone().cross(v).dot(b.clone().sub(a)) > 0;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      if (right) this.quad(p[i], p[j], q[j], q[i]);
      else this.quad(p[j], p[i], q[i], q[j]);
    }
    if (!ends) return;
    if (right) {
      this.quad(q[0], q[1], q[2], q[3]);
      this.quad(p[3], p[2], p[1], p[0]);
    } else {
      this.quad(q[3], q[2], q[1], q[0]);
      this.quad(p[0], p[1], p[2], p[3]);
    }
  }

  tube(a: Vector3, b: Vector3, u: Vector3, v: Vector3, ends: boolean): void {
    const n = u.length() > 0.06 ? 20 : 8;
    const flip = u.clone().cross(v).dot(b.clone().sub(a)) < 0 ? -1 : 1;
    const out = (i: number) => u.clone().multiplyScalar(Math.cos((i / n) * 2 * Math.PI)).addScaledVector(v, flip * Math.sin((i / n) * 2 * Math.PI));
    for (let i = 0; i < n; i++) {
      const [r, s] = [out(i), out(i + 1)];
      this.quad(a.clone().add(r), a.clone().add(s), b.clone().add(s), b.clone().add(r));
      // smooth normals round the tube
      const k = this.nor.length - 18;
      const [nr, ns] = [r.normalize(), s.normalize()];
      [nr, ns, ns, nr, ns, nr].forEach((w, t) => this.nor.splice(k + t * 3, 3, w.x, w.y, w.z));
      if (!ends) continue;
      this.quad(b, b.clone().add(out(i)), b.clone().add(out(i + 1)), b);
      this.pos.length -= 9;
      this.nor.length -= 9;
    }
  }
}

function add(g: Mesher, m: StructuralMember): void {
  const { dir, width, depth, length } = memberAxes(m);
  const a = new Vector3(m.from.x, m.from.y, m.from.z);
  const b = new Vector3(m.to.x, m.to.y, m.to.z);
  const { shape, w, d } = m.section;
  const [u, v] = [width.clone().multiplyScalar(w / 2), depth.clone().multiplyScalar(d / 2)];
  if (shape === 'truss') return truss(g, a, b, dir, width, depth, length, w, d);
  if (shape === 'round') return g.tube(a, b, u, v, m.kind === 'column');
  if (shape === 'rect') return g.box(a, b, u, v);
  const t = Math.max(0.008, d * THIN);
  for (const s of [-1, 1]) {
    const off = depth.clone().multiplyScalar(s * (d / 2 - t / 2));
    g.box(a.clone().add(off), b.clone().add(off), u, depth.clone().multiplyScalar(t / 2));
  }
  g.box(a, b, width.clone().multiplyScalar(t * 0.35), depth.clone().multiplyScalar(d / 2 - t), false);
}

/** Two chords with posts and diagonals between, leaning towards the middle. */
function truss(g: Mesher, a: Vector3, b: Vector3, dir: Vector3, width: Vector3, depth: Vector3, length: number, w: number, d: number): void {
  const chord = Math.min(0.16, Math.max(0.05, d * 0.12));
  const half = d / 2 - chord / 2;
  const at = (x: number, y: number) => a.clone().addScaledVector(dir, x).addScaledVector(depth, y);
  const cu = width.clone().multiplyScalar(Math.max(chord, w) / 2);
  for (const s of [-1, 1]) g.box(at(0, s * half), at(length, s * half), cu, depth.clone().multiplyScalar(chord / 2));
  const n = Math.max(2, Math.round(length / (d * 1.15) / 2) * 2);
  const step = length / n;
  const bar = chord * 0.3;
  const web = width.clone().multiplyScalar(bar);
  for (let i = 0; i <= n; i++) g.box(at(i * step, -half), at(i * step, half), web, dir.clone().multiplyScalar(bar), false);
  for (let i = 0; i < n; i++) {
    const [y0, y1] = i < n / 2 ? [half, -half] : [-half, half];
    const [p, q] = [at(i * step, y0), at((i + 1) * step, y1)];
    const across = q.clone().sub(p).cross(width).normalize().multiplyScalar(bar);
    g.box(p, q, web, across, false);
  }
}

export function buildMembers(members: StructuralMember[]): MemberMesh {
  const g = new Mesher();
  const ends: number[] = [];
  for (const m of members) {
    add(g, m);
    const { dir, width, depth } = memberAxes(m);
    g.unwrap(dir, width, depth);
    ends.push(g.pos.length / 9);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(g.pos), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(g.nor), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(g.uv), 2));
  return {
    geometry,
    memberAt(face) {
      let [lo, hi] = [0, ends.length - 1];
      while (lo < hi) {
        const k = (lo + hi) >> 1;
        if (face < ends[k]) hi = k;
        else lo = k + 1;
      }
      return members[lo];
    },
  };
}
