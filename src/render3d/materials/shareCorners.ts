import { BufferAttribute, BufferGeometry } from 'three';

/**
 * Lets triangles share corners that agree in every attribute, so the GPU works out each only once (often a quarter
 * of the points). Looks exactly the same: hard edges and texture seams differ in an attribute and stay apart.
 * Geometry that is already indexed comes back untouched.
 */
export function shareCorners(g: BufferGeometry): BufferGeometry {
  const names = Object.keys(g.attributes);
  const count = g.attributes.position?.count ?? 0;
  const plain = names.every((n) => g.attributes[n] instanceof BufferAttribute && g.attributes[n].array instanceof Float32Array);
  if (g.index || !count || !plain) return g;

  // compared bit by bit
  const columns = names.map((n) => {
    const { array, itemSize } = g.attributes[n];
    return { bits: new Uint32Array(array.buffer, array.byteOffset, array.length), size: itemSize };
  });
  const same = (a: number, b: number) => {
    for (const { bits, size } of columns) for (let c = 0; c < size; c++) if (bits[a * size + c] !== bits[b * size + c]) return false;
    return true;
  };
  const slots = 2 ** Math.ceil(Math.log2(count * 2));
  const table = new Int32Array(slots).fill(-1);
  const index = new Uint32Array(count);
  const kept = new Uint32Array(count);
  let n = 0;
  for (let i = 0; i < count; i++) {
    let h = 17;
    for (const { bits, size } of columns)
      for (let c = 0; c < size; c++) {
        h = Math.imul(h ^ bits[i * size + c], 0x9e3779b1);
        h ^= h >>> 15;
      }
    let slot = h & (slots - 1);
    while (table[slot] >= 0 && !same(i, kept[table[slot]])) slot = (slot + 1) & (slots - 1);
    if (table[slot] < 0) {
      kept[n] = i;
      table[slot] = n++;
    }
    index[i] = table[slot];
  }

  const out = new BufferGeometry();
  out.name = g.name;
  out.userData = g.userData;
  for (const name of names) {
    const { array, itemSize, normalized } = g.attributes[name];
    const data = new Float32Array(n * itemSize);
    for (let i = 0; i < n; i++) for (let c = 0; c < itemSize; c++) data[i * itemSize + c] = array[kept[i] * itemSize + c];
    out.setAttribute(name, new BufferAttribute(data, itemSize, normalized));
  }
  out.setIndex(new BufferAttribute(n < 65535 ? new Uint16Array(index) : index, 1));
  for (const { start, count: size, materialIndex } of g.groups) out.addGroup(start, size, materialIndex);
  out.boundingBox = g.boundingBox;
  out.boundingSphere = g.boundingSphere;
  return out;
}
