import { BufferAttribute, BufferGeometry } from 'three';

const PER_LEAF = 6; // vertices LeafBuilder.leaf() writes

/** Cheaper stand-in for a crown seen from further away: every n-th leaf, enlarged to keep the cover. */
export function thinLeaves(source: BufferGeometry, n: number): BufferGeometry {
  const pos = source.attributes.position.array;
  const leaves = Math.floor(pos.length / 3 / PER_LEAF / n);
  const grow = Math.sqrt(n);
  const out = new BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const from = source.attributes[name].array;
    const to = new Float32Array(leaves * PER_LEAF * 3);
    for (let l = 0; l < leaves; l++) {
      const s = l * n * PER_LEAF * 3;
      for (let k = 0; k < PER_LEAF * 3; k++) {
        const anchor = from[s + (k % 3)]; // the leaf's first vertex is its base
        to[l * PER_LEAF * 3 + k] = name === 'position' ? anchor + (from[s + k] - anchor) * grow : from[s + k];
      }
    }
    out.setAttribute(name, new BufferAttribute(to, 3));
  }
  return out;
}
