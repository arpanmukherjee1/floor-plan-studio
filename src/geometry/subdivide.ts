/**
 * Catmull-Clark subdivision on polygon cages. Pure data in/out, shared by catalog furniture
 * (cushions, bedding) and the Object Studio. Boundary edges stay sharp; so do `creases`.
 */

export interface Cage {
  positions: number[]; // xyz…
  faces: number[][]; // CCW vertex loops, any size >= 3
}

const edgeKey = (a: number, b: number): string => (a < b ? `${a}_${b}` : `${b}_${a}`);

export function catmullClark(cage: Cage, levels: number, creases: ReadonlySet<string> = new Set()): Cage {
  let mesh = cage;
  let sharp = creases;
  for (let i = 0; i < levels; i++) [mesh, sharp] = subdivide(mesh, sharp);
  return mesh;
}

export { edgeKey };

/** One level. Vertices come out as: the old ones, one per face, one per edge in order of first use. */
export function subdivide({ positions: P, faces }: Cage, creases: ReadonlySet<string>): [Cage, Set<string>] {
  const nv = P.length / 3;
  const out: number[] = new Array(nv * 3).fill(0);
  const push = (x: number, y: number, z: number) => out.push(x, y, z) / 3 - 1;

  const facePoint = faces.map((f) => {
    let x = 0, y = 0, z = 0;
    for (const i of f) { x += P[i * 3]; y += P[i * 3 + 1]; z += P[i * 3 + 2]; }
    return push(x / f.length, y / f.length, z / f.length);
  });

  interface Edge { a: number; b: number; faces: number[]; point: number; sharp: boolean }
  const edges = new Map<string, Edge>();
  faces.forEach((f, fi) => {
    for (let k = 0; k < f.length; k++) {
      const a = f[k], b = f[(k + 1) % f.length], key = edgeKey(a, b);
      const e = edges.get(key);
      if (e) e.faces.push(fi);
      else edges.set(key, { a, b, faces: [fi], point: -1, sharp: false });
    }
  });

  const nextCreases = new Set<string>();
  const vEdges: Edge[][] = Array.from({ length: nv }, () => []);
  const vFaces: number[][] = Array.from({ length: nv }, () => []);
  faces.forEach((f, fi) => f.forEach((v) => vFaces[v].push(fi)));
  for (const [key, e] of edges) {
    e.sharp = e.faces.length !== 2 || creases.has(key);
    const m = [0, 1, 2].map((c) => (P[e.a * 3 + c] + P[e.b * 3 + c]) / 2);
    if (!e.sharp) {
      const [f0, f1] = e.faces;
      for (let c = 0; c < 3; c++) m[c] = (m[c] * 2 + out[facePoint[f0] * 3 + c] + out[facePoint[f1] * 3 + c]) / 4;
    }
    e.point = push(m[0], m[1], m[2]);
    if (e.sharp) {
      nextCreases.add(edgeKey(e.a, e.point));
      nextCreases.add(edgeKey(e.b, e.point));
    }
    vEdges[e.a].push(e);
    vEdges[e.b].push(e);
  }

  for (let v = 0; v < nv; v++) {
    const sharp = vEdges[v].filter((e) => e.sharp);
    for (let c = 0; c < 3; c++) {
      const p = P[v * 3 + c];
      let q = p;
      if (sharp.length === 2) {
        const o = sharp.map((e) => P[(e.a === v ? e.b : e.a) * 3 + c]);
        q = (o[0] + o[1] + 6 * p) / 8;
      } else if (sharp.length < 2 && vFaces[v].length) {
        const n = vEdges[v].length;
        let F = 0, R = 0;
        for (const f of vFaces[v]) F += out[facePoint[f] * 3 + c];
        for (const e of vEdges[v]) R += (P[e.a * 3 + c] + P[e.b * 3 + c]) / 2;
        q = (F / vFaces[v].length + (2 * R) / n + (n - 3) * p) / n;
      }
      out[v * 3 + c] = q;
    }
  }

  const next: number[][] = [];
  faces.forEach((f, fi) => {
    for (let k = 0; k < f.length; k++) {
      const v = f[k], after = f[(k + 1) % f.length], before = f[(k + f.length - 1) % f.length];
      next.push([v, edges.get(edgeKey(v, after))!.point, facePoint[fi], edges.get(edgeKey(before, v))!.point]);
    }
  });
  return [{ positions: out, faces: next }, nextCreases];
}

/** Unit cube cage (-0.5..0.5), the usual starting point. */
export function boxCage(w = 1, h = 1, d = 1): Cage {
  const [x, y, z] = [w / 2, h / 2, d / 2];
  return {
    positions: [-x, -y, z, x, -y, z, x, y, z, -x, y, z, -x, -y, -z, x, -y, -z, x, y, -z, -x, y, -z],
    faces: [[0, 1, 2, 3], [5, 4, 7, 6], [1, 5, 6, 2], [4, 0, 3, 7], [3, 2, 6, 7], [4, 5, 1, 0]],
  };
}
