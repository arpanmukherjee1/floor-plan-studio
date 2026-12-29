import { edgeKey, subdivide } from '../../geometry/subdivide';
import { bounds, type EditCage } from './cage';
import { allEdges, faceNormal } from './cageOps';
import { tubeCage, type SharpCage } from './cageShapes';

/** Upholstery piping: a cord sewn along edges of a cage, following its smooth surface. */

type P3 = [number, number, number];

/**
 * Where an upholsterer would put the seams: edges that turn by more than `degrees` around the two big faces
 * (across the thinnest side). Corners of the border between them stay plain.
 */
export function hardEdges(cage: EditCage, degrees = 38): string[] {
  const sides = new Map<string, number[][]>();
  for (const f of cage.faces) {
    const n = faceNormal(cage, f);
    f.forEach((v, i) => {
      const k = edgeKey(v, f[(i + 1) % f.length]);
      sides.set(k, [...(sides.get(k) ?? []), n]);
    });
  }
  const { min, max } = bounds(cage.positions);
  const thin = [1, 0, 2].reduce((a, b) => (max[b] - min[b] < max[a] - min[a] - 1e-6 ? b : a));
  const limit = Math.cos((degrees * Math.PI) / 180);
  return [...sides].filter(([, [a, b]]) => b && Math.max(Math.abs(a[thin]), Math.abs(b[thin])) > 0.7 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < limit).map(([k]) => k);
}

/** Join edges into runs of vertices. A closed run repeats its first vertex at the end. */
export function chains(edges: string[]): number[][] {
  const left = new Set(edges);
  const at = new Map<number, string[]>();
  for (const k of edges) for (const v of k.split('_').map(Number)) at.set(v, [...(at.get(v) ?? []), k]);
  const take = (v: number): number | undefined => {
    const k = at.get(v)?.find((e) => left.has(e));
    if (!k) return undefined;
    left.delete(k);
    const [a, b] = k.split('_').map(Number);
    return a === v ? b : a;
  };
  const out: number[][] = [];
  // open runs start at their ends, loops anywhere
  const starts = [...at.keys()].sort((a, b) => (at.get(b)!.length % 2) - (at.get(a)!.length % 2));
  for (const start of starts)
    for (;;) {
      const run = [start];
      for (let v = take(start); v !== undefined; v = take(v)) run.push(v);
      if (run.length < 2) break;
      out.push(run);
    }
  return out;
}

/** Where runs of cage edges end up on the surface after `levels` of subdivision. */
export function onSurface(cage: EditCage, runs: number[][], levels: number): P3[][] {
  let mesh: { positions: number[]; faces: number[][] } = cage;
  let creases: ReadonlySet<string> = cage.creases;
  let paths = runs;
  for (let l = 0; l < levels; l++) {
    const first = mesh.positions.length / 3 + mesh.faces.length;
    const mid = new Map(allEdges({ ...cage, faces: mesh.faces }).map((k, i) => [k, first + i]));
    paths = paths.map((run) => run.flatMap((v, i) => (i + 1 < run.length ? [v, mid.get(edgeKey(v, run[i + 1]))!] : [v])));
    [mesh, creases] = subdivide(mesh, creases);
  }
  return paths.map((run) => run.map((v) => mesh.positions.slice(v * 3, v * 3 + 3) as P3));
}

/** Cords of `radius` along the given cage edges: eight-sided, which shades round without subdivision. */
export function pipingCages(cage: EditCage, edges: string[], levels: number, radius: number): SharpCage[] {
  return onSurface(cage, chains(edges), Math.min(levels, 2)).map((path) => {
    const closed = path.length > 3 && path[0].every((v, i) => v === path[path.length - 1][i]);
    return tubeCage(closed ? path.slice(0, -1) : path, radius, closed);
  });
}
