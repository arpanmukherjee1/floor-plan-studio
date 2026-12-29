import type { CustomPart } from '../../types/model';
import { edgeKey } from '../../geometry/subdivide';
import { basicCage, buildPart, type PartShapeInput } from '../buildPart';
import { type EditCage, bounds, cageOf, compact, storeCage } from './cage';
import { deformPoint, isDeformed } from './deform';
import { loopCut } from './cageOps';
import { filletPolyline, smoothProfile } from './profile';
import { extrudeSurface, turnedCage } from './shapes';

/** Turn any part into an editable mesh that looks the same, with taper/twist/bend baked into the cage. */
export function toMesh(part: CustomPart): CustomPart {
  if (part.shape === 'mesh' && !isDeformed(part)) return part;
  let cage = startCage(part);
  if (part.shape === 'box' && (part.twist || part.bend)) cage = sliced(cage, 6);
  if (isDeformed(part)) {
    const p = [...cage.positions];
    for (let i = 0; i < p.length; i += 3) [p[i], p[i + 1], p[i + 2]] = deformPoint([p[i], p[i + 1], p[i + 2]], part);
    cage = { ...cage, positions: p };
  }
  const { mesh, size } = storeCage(cage);
  const next: CustomPart = { ...part, shape: 'mesh', mesh, size, taper: 0, twist: 0, bend: 0, bevel: 0, subdivision: levelFor(part) };
  delete next.profile;
  return next;
}

const levelFor = (p: PartShapeInput) => (p.shape === 'lathe' ? Math.max(1, Math.min(2, p.subdivision)) : p.shape === 'extrude' ? 0 : p.subdivision);

function startCage(part: CustomPart): EditCage {
  const { shape, size, subdivision } = part;
  const none = new Set<string>();
  if (shape === 'mesh') return cageOf(part);
  if (shape === 'extrude') {
    const curve = smoothProfile(part.profile ?? [], Math.min(1, subdivision), true);
    return { ...extrudeSurface(curve.map((p) => ({ x: (p.x - 0.5) * size.x, y: (p.y - 0.5) * size.y })), size.z, 0), creases: none };
  }
  if (shape === 'lathe') {
    const curve = smoothProfile(part.profile ?? [], 0, false).map((p) => ({ x: (p.x * size.x) / 2, y: (p.y - 0.5) * size.y }));
    const cage = turnedCage(filletPolyline(curve, part.bevel, false, 1), 16, size.z / size.x);
    return compact({ ...cage, creases: ringCreases(part, cage) });
  }
  // without smoothing the simplest cage is the easiest to edit; a rounded edge can be added with creases or loops
  const cage = basicCage(subdivision ? part : { ...part, bevel: 0 });
  if (!subdivision) return { ...cage, creases: none };
  // subdivided basic shapes are stretched back to `size`; grow the cage by the same factor
  const g = buildPart({ ...part, shape: 'mesh', mesh: storeCage(cage).mesh, taper: 0, twist: 0, bend: 0 });
  const got = bounds(g.attributes.position.array);
  g.dispose();
  const want = bounds(cage.positions);
  const k = [0, 1, 2].map((i) => (want.max[i] - want.min[i]) / (got.max[i] - got.min[i] || 1));
  return { faces: cage.faces, positions: cage.positions.map((v, i) => v * k[i % 3]), creases: none };
}

/** Profile corners (doubled points) become creased rings. */
function ringCreases(part: CustomPart, cage: { positions: number[]; faces: number[][] }): Set<string> {
  const pts = part.profile ?? [];
  const heights = new Set<string>();
  pts.forEach((p, i) => {
    const q = pts[i + 1];
    if (q && q.x === p.x && q.y === p.y && p.x > 0) heights.add(tag((p.x * part.size.x) / 2, (p.y - 0.5) * part.size.y));
  });
  const flat = part.size.z / part.size.x;
  const at = (v: number) => tag(Math.hypot(cage.positions[v * 3], cage.positions[v * 3 + 2] / flat), cage.positions[v * 3 + 1]);
  const out = new Set<string>();
  for (const f of cage.faces)
    f.forEach((v, i) => {
      const w = f[(i + 1) % f.length];
      if (at(v) === at(w) && heights.has(at(v))) out.add(edgeKey(v, w));
    });
  return out;
}
const tag = (r: number, y: number) => `${Math.round(r * 1e4)},${Math.round(y * 1e4)}`;

/** Extra loops up the height of a box cage. */
function sliced(cage: EditCage, count: number): EditCage {
  const { min, max } = bounds(cage.positions);
  let out = cage;
  for (let s = 1; s < count; s++) {
    const y = min[1] + ((max[1] - min[1]) * s) / count;
    const at = (v: number) => out.positions[v * 3 + 1];
    for (const f of out.faces) {
      const i = f.findIndex((v, k) => at(v) < y - 1e-6 && at(f[(k + 1) % f.length]) > y + 1e-6);
      if (i < 0) continue;
      const a = f[i], b = f[(i + 1) % f.length];
      const [from, to] = a < b ? [a, b] : [b, a];
      out = loopCut(out, edgeKey(a, b), (y - at(from)) / (at(to) - at(from))).cage;
      break;
    }
  }
  return out;
}
