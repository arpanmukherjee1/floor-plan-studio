import type { BufferGeometry } from 'three';

export interface CoarseShape {
  position: Float32Array;
  /** Not of unit length. */
  normal: Float32Array;
  uv?: Float32Array;
  index: Uint32Array;
}

const known = new WeakMap<BufferGeometry, { cell: number; shape: CoarseShape }>();

/**
 * The same shape without detail smaller than `cell`: corners in one cell of a grid that face the same way become
 * one, and triangles that shrink to nothing go. Corners stay where one of them was, so thin boards keep their two
 * sides. Remembered per geometry: after an edit only what changed is worked out again.
 */
export function coarser(g: BufferGeometry, cell: number): CoarseShape {
  const hit = known.get(g);
  if (hit && Math.abs(hit.cell / cell - 1) < 0.1) return hit.shape;
  const { position: p, normal: n, uv: texture } = g.attributes;
  const count = g.index?.count ?? p.count;
  const corner = new Int32Array(p.count).fill(-1); // of the source -> of the result
  const slots = 2 ** Math.ceil(Math.log2(p.count * 2 + 2));
  const table = new Int32Array(slots).fill(-1);
  const keys = new Int32Array(p.count * 4);
  const position = new Float32Array(p.count * 3);
  const normal = new Float32Array(p.count * 3);
  const uv = texture && new Float32Array(p.count * 2);
  let kept = 0;
  const place = (i: number): number => {
    if (corner[i] >= 0) return corner[i];
    const [x, y, z, nx, ny, nz] = [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)];
    const [ax, ay, az] = [Math.abs(nx), Math.abs(ny), Math.abs(nz)];
    const facing = ax >= ay && ax >= az ? (nx > 0 ? 0 : 1) : ay >= az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
    const [cx, cy, cz] = [Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)];
    let slot = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791) ^ Math.imul(facing, 2654435761)) & (slots - 1);
    for (;;) {
      const k = table[slot];
      if (k < 0) {
        keys.set([cx, cy, cz, facing], kept * 4);
        position.set([x, y, z], kept * 3);
        uv?.set([texture.getX(i), texture.getY(i)], kept * 2);
        table[slot] = kept;
        corner[i] = kept++;
        break;
      }
      if (keys[k * 4] === cx && keys[k * 4 + 1] === cy && keys[k * 4 + 2] === cz && keys[k * 4 + 3] === facing) {
        corner[i] = k;
        break;
      }
      slot = (slot + 1) & (slots - 1);
    }
    const c = corner[i] * 3;
    normal[c] += nx;
    normal[c + 1] += ny;
    normal[c + 2] += nz;
    return corner[i];
  };
  const index = new Uint32Array(count);
  let used = 0;
  for (let t = 0; t + 2 < count; t += 3) {
    const a = place(g.index ? g.index.getX(t) : t);
    const b = place(g.index ? g.index.getX(t + 1) : t + 1);
    const c = place(g.index ? g.index.getX(t + 2) : t + 2);
    if (a === b || b === c || a === c) continue;
    index[used++] = a;
    index[used++] = b;
    index[used++] = c;
  }
  const shape: CoarseShape = { uv: uv?.slice(0, kept * 2), position: position.slice(0, kept * 3), normal: normal.slice(0, kept * 3), index: index.slice(0, used) };
  known.set(g, { cell, shape });
  return shape;
}
