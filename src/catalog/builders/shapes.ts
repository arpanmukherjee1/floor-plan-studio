import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CurvePath,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  LineCurve3,
  Path,
  QuadraticBezierCurve3,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { catmullClark, type Cage } from '../../geometry/subdivide';

/**
 * Hard-surface shapes for furniture. All are centred on the origin unless noted, in metres, with every
 * edge eased so it catches light. Soft shapes (cushions, bedding) are in cloth.ts.
 */

export type P3 = readonly [number, number, number];
export type P2 = readonly [number, number];
const CREASE = 0.6; // radians: sharper edges than this stay hard

/** Box with rounded edges. */
export function box(w: number, h: number, d: number, radius = 0.003): BufferGeometry {
  const r = Math.min(radius, Math.min(w, h, d) * 0.499);
  const segments = r > 0.012 ? 4 : 2;
  const { sides, normals } = (roundedBoxes[segments] ??= unitBox(segments));
  const position = new Float32Array(normals.length);
  const middle = [w / 2 - r, h / 2 - r, d / 2 - r]; // the box that the edges are rounded around
  for (let i = 0; i < position.length; i++) position[i] = sides[i] * middle[i % 3] + normals[i] * r;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normals.slice(), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array((position.length / 3) * 2), 2)); // Kit fills them in
  return g;
}

/** Which way each corner of a rounded box lies, and its normal: the same for all sizes. Furniture has thousands of boxes. */
function unitBox(segments: number): { sides: Int8Array; normals: Float32Array } {
  const { position, normal } = new RoundedBoxGeometry(1, 1, 1, segments, 0.25).attributes;
  return { sides: Int8Array.from(position.array, Math.sign), normals: Float32Array.from(normal.array) };
}
const roundedBoxes: Record<number, ReturnType<typeof unitBox>> = {};

/** Silhouette (radius, height) spun around Y; heights are absolute. */
export function lathe(points: readonly P2[], segments = 40): BufferGeometry {
  return toCreasedNormals(new LatheGeometry(points.map(([r, y]) => new Vector2(Math.max(r, 1e-5), y)), segments), CREASE);
}

/** Smooth silhouette through a few control points. */
export function turned(points: readonly P2[], segments = 40, steps = 32): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map(([r, y]) => new Vector3(r, y, 0)), false, 'centripetal');
  return lathe(curve.getPoints(steps).map((p) => [p.x, p.y] as const), segments);
}

/** Cylinder or cone with eased rims, standing on y = 0. */
export function cylinder(rBottom: number, h: number, rTop = rBottom, bevel = 0.002, segments = 36): BufferGeometry {
  const b = Math.min(bevel, h / 2.01, rBottom, rTop);
  const arc = [0, 30, 60, 90].map((a) => [Math.sin((a * Math.PI) / 180) * b, b - Math.cos((a * Math.PI) / 180) * b]);
  return lathe(
    [[0, 0], ...arc.map(([x, y]) => [rBottom - b + x, y] as const), ...arc.toReversed().map(([x, y]) => [rTop - b + x, h - y] as const), [0, h]],
    segments,
  );
}

/** Round bar through points, with bends of the given radius. */
export function pipe(points: readonly P3[], r: number, bend = 0.03, sides = 14, closed = false): BufferGeometry {
  const P = points.map((p) => new Vector3(...p));
  const path = new CurvePath<Vector3>();
  const n = P.length;
  const corner = (i: number) => {
    const [a, b, c] = [P[(i + n - 1) % n], P[i % n], P[(i + 1) % n]];
    const reach = Math.min(bend, a.distanceTo(b) * 0.499, b.distanceTo(c) * 0.499);
    return [b.clone().lerp(a, reach / a.distanceTo(b)), b, b.clone().lerp(c, reach / b.distanceTo(c))];
  };
  const bends = P.map((p, i) => (closed || (i > 0 && i < n - 1) ? corner(i) : [p, p, p]));
  for (let i = 0; i < n; i++) {
    const [from, mid, to] = bends[i];
    if (from !== to) path.add(new QuadraticBezierCurve3(from, mid, to));
    if (i < n - 1 || closed) path.add(new LineCurve3(to, bends[(i + 1) % n][0]));
  }
  const tube = new TubeGeometry(path, Math.min(400, Math.ceil(path.getLength() / Math.max(bend / 4, 0.006))), r, sides, closed);
  if (closed) return tube;
  const cap = (p: Vector3) => new SphereGeometry(r, sides, 6).translate(p.x, p.y, p.z);
  return merge([tube, cap(P[0]), cap(P[n - 1])]);
}

/** Bar following a smooth curve through the points. */
export function curvedPipe(points: readonly P3[], r: number, closed = false, sides = 12): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), closed, 'centripetal');
  return new TubeGeometry(curve, Math.max(24, points.length * 10), r, sides, closed);
}

/** Outline in XY pushed along Z, centred on z = 0. */
export function extrude(outline: readonly P2[] | Shape, depth: number, bevel = 0.003, curveSegments = 24): BufferGeometry {
  const shape = outline instanceof Shape ? outline : new Shape(outline.map(([x, y]) => new Vector2(x, y)));
  const g = new ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments,
  }).translate(0, 0, -depth / 2 + bevel);
  return toCreasedNormals(g, CREASE);
}

/** Rectangle outline with rounded corners, for extrude(). Centred. */
export function roundedRect(w: number, h: number, r: number): Shape {
  const [x, y] = [w / 2, h / 2];
  const k = Math.min(r, x, y);
  return new Shape()
    .moveTo(-x + k, -y).lineTo(x - k, -y).absarc(x - k, -y + k, k, -Math.PI / 2, 0, false)
    .lineTo(x, y - k).absarc(x - k, y - k, k, 0, Math.PI / 2, false)
    .lineTo(-x + k, y).absarc(-x + k, y - k, k, Math.PI / 2, Math.PI, false)
    .lineTo(-x, -y + k).absarc(-x + k, -y + k, k, Math.PI, Math.PI * 1.5, false) as Shape;
}

/** Subdivision surface from a coarse cage. */
export function smooth(cage: Cage, levels = 3, creases?: ReadonlySet<string>): BufferGeometry {
  return fromCage(catmullClark(cage, levels, creases));
}

export function fromCage({ positions, faces }: Cage): BufferGeometry {
  const index: number[] = [];
  for (const f of faces) for (let i = 1; i < f.length - 1; i++) index.push(f[0], f[i], f[i + 1]);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * Skin over stacked rings (each the same number of points, listed so the outside faces out when rings go up
 * counter-clockwise seen from above). Ends are closed with a fan. Used for tubs, bowls and shells.
 */
export function loft(rings: readonly (readonly P3[])[], capStart = true, capEnd = true): BufferGeometry {
  const n = rings[0].length;
  const positions = rings.flat(2) as number[];
  const index: number[] = [];
  for (let r = 0; r < rings.length - 1; r++)
    for (let i = 0; i < n; i++) {
      const [a, b] = [r * n + i, r * n + ((i + 1) % n)];
      index.push(a, b, a + n, b, b + n, a + n);
    }
  const cap = (ring: number, down: boolean) => {
    const centre = positions.length / 3;
    const c = [0, 1, 2].map((k) => rings[ring].reduce((s, p) => s + p[k], 0) / n);
    positions.push(...c);
    for (let i = 0; i < n; i++) {
      const [a, b] = [ring * n + i, ring * n + ((i + 1) % n)];
      index.push(...(down ? [centre, b, a] : [centre, a, b]));
    }
  };
  if (capStart) cap(0, true);
  if (capEnd) cap(rings.length - 1, false);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Rounded-rectangle to ellipse ring at height y: `power` 2 = ellipse, 4+ = squarish. */
export function ring(w: number, d: number, y: number, power = 2, cx = 0, cz = 0, n = 56): P3[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (-i / n) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const f = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / power);
    return [cx + (w / 2) * f(c), y, cz + (d / 2) * f(s)] as const;
  });
}

/** Box with a regular grid of vertices, welded, ready to be bent or puffed. */
export function gridBox(w: number, h: number, d: number, cell: number): BufferGeometry {
  const n = (v: number) => Math.max(2, Math.min(60, Math.round(v / cell)));
  const g = new BoxGeometry(w, h, d, n(w), n(h), n(d));
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  return mergeVertices(g, 1e-5);
}

/** Joins geometries that may differ in indexing and UVs. Keeps position and normal only. */
export function merge(list: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(
    list.map((g) => {
      const flat = g.index ? g.toNonIndexed() : g;
      for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
      return flat;
    }),
  );
}

/** Horizontal board with rounded corners: table tops, shelves, seats. Thickness along Y. */
export function slab(w: number, d: number, thickness: number, corner = 0.01, bevel = 0.003): BufferGeometry {
  return extrude(roundedRect(w, d, corner), thickness, bevel).rotateX(-Math.PI / 2);
}

/** Slab with a rectangular opening (worktop round a sink). `hole` is [x, z, w, d]. */
export function slabWithHole(w: number, d: number, thickness: number, [hx, hz, hw, hd]: readonly [number, number, number, number], bevel = 0.003): BufferGeometry {
  const outline = roundedRect(w, d, 0.004);
  outline.holes.push(new Path(roundedRect(hw, hd, 0.02).getPoints(8).map((p) => new Vector2(p.x + hx, p.y - hz))));
  return extrude(outline, thickness, bevel).rotateX(-Math.PI / 2);
}

/** Scales X and Z along the height: `bottom` at the foot, `top` at the head (1 = unchanged). */
export function taper(g: BufferGeometry, bottom: number, top = 1): BufferGeometry {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = bottom + ((top - bottom) * (pos.getY(i) - min.y)) / (max.y - min.y);
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
  }
  return g;
}

/** Wraps a part that runs along X round a vertical axis `radius` in front of it (+Z). The middle stays put. */
export function bend(g: BufferGeometry, radius: number): BufferGeometry {
  const { position: pos, normal } = g.attributes;
  for (let i = 0; i < pos.count; i++) {
    const a = pos.getX(i) / radius;
    const r = radius - pos.getZ(i);
    pos.setXYZ(i, Math.sin(a) * r, pos.getY(i), radius - Math.cos(a) * r);
    if (normal) {
      const [nx, nz] = [normal.getX(i), normal.getZ(i)];
      normal.setXYZ(i, nx * Math.cos(a) - nz * Math.sin(a), normal.getY(i), nx * Math.sin(a) + nz * Math.cos(a));
    }
  }
  return g;
}
