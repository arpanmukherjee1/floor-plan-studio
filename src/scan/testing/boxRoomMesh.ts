import { vertexNormals } from '../capture/meshOps';
import type { RoomScan, ScanMesh } from '../types';
import { seededRandom } from './demoWalk';

/** Clean, coarse meshes like those other scanning apps export. For tests of the conversion alone. */

export interface Hole {
  /** Index of the outline edge it sits in. */
  edge: number;
  from: number;
  to: number;
  bottom: number;
  top: number;
}

/**
 * Inside surfaces of one room. The outline is given in plan order (x right, y down), clockwise on screen.
 * Walls are subdivided so that holes can be left out; `noise` moves vertices in metres.
 */
export function roomMesh(outline: [number, number][], height: number, holes: Hole[] = [], { ceiling = true, noise = 0 } = {}): ScanMesh {
  const P: number[] = [];
  const I: number[] = [];
  const random = seededRandom(5);
  const jitter = () => (random() - 0.5) * 2 * noise;
  const quad = (corners: number[][]) => {
    const n = P.length / 3;
    for (const c of corners) P.push(c[0] + jitter(), c[1] + jitter(), c[2] + jitter());
    I.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const STEP = 0.1;
  outline.forEach((a, edge) => {
    const b = outline[(edge + 1) % outline.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (t: number) => [a[0] + ((b[0] - a[0]) * t) / length, a[1] + ((b[1] - a[1]) * t) / length];
    for (let u = 0; u < length - 1e-6; u += STEP)
      for (let y = 0; y < height - 1e-6; y += STEP) {
        const [u1, y1] = [Math.min(length, u + STEP), Math.min(height, y + STEP)];
        const [cu, cy] = [(u + u1) / 2, (y + y1) / 2];
        if (holes.some((h) => h.edge === edge && cu > h.from && cu < h.to && cy > h.bottom && cy < h.top)) continue;
        const [p, q] = [at(u), at(u1)];
        quad([[p[0], y, p[1]], [q[0], y, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]);
      }
  });
  // floor and ceiling cells whose centre is inside
  const xs = outline.map((p) => p[0]);
  const ys = outline.map((p) => p[1]);
  const inside = (x: number, y: number) =>
    outline.reduce((r, a, i) => {
      const b = outline[(i + 1) % outline.length];
      return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !r : r;
    }, false);
  for (let x = Math.min(...xs); x < Math.max(...xs); x += STEP)
    for (let z = Math.min(...ys); z < Math.max(...ys); z += STEP) {
      if (!inside(x + STEP / 2, z + STEP / 2)) continue;
      const [x1, z1] = [x + STEP, z + STEP];
      quad([[x, 0, z], [x, 0, z1], [x1, 0, z1], [x1, 0, z]]);
      if (ceiling) quad([[x, height, z], [x1, height, z], [x1, height, z1], [x, height, z1]]);
    }
  const positions = Float32Array.from(P);
  const indices = Uint32Array.from(I);
  return { positions, indices, normals: vertexNormals(positions, indices), groups: [{ page: -1, start: 0, count: indices.length }], pages: [] };
}

/** Closed box standing in the room, as furniture. Appended to the mesh. */
export function addBox(mesh: ScanMesh, center: [number, number], size: [number, number, number]): ScanMesh {
  const [w, h, d] = size;
  const P: number[] = [];
  const I: number[] = [];
  const [x0, x1, z0, z1] = [center[0] - w / 2, center[0] + w / 2, center[1] - d / 2, center[1] + d / 2];
  const face = (...c: number[][]) => {
    const n = P.length / 3;
    c.forEach((p) => P.push(...p));
    I.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  face([x0, h, z0], [x0, h, z1], [x1, h, z1], [x1, h, z0]);
  face([x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]);
  face([x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0]);
  face([x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]);
  face([x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1]);
  const extra = Float32Array.from(P);
  const offset = mesh.positions.length / 3;
  const join = (a: Float32Array, b: Float32Array) => Float32Array.from([...a, ...b]);
  const indices = Uint32Array.from([...mesh.indices, ...I.map((i) => i + offset)]);
  return { ...mesh, positions: join(mesh.positions, extra), normals: join(mesh.normals, vertexNormals(extra, I)), indices, groups: [{ page: -1, start: 0, count: indices.length }] };
}

export const asScan = (mesh: ScanMesh): RoomScan => ({ name: 'Test', mesh, markers: [], path: [], source: 'file', capturedAt: '2026-01-01T00:00:00.000Z' });
