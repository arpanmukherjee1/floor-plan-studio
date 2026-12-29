import { Mesh, type BufferGeometry, type Object3D } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Lets triangles share their identical corner points, which makes the exported file several times smaller.
 * Hard edges and texture seams stay: points are only shared when position, normal and texture position agree.
 */
export function weld(root: Object3D): void {
  const done = new Map<BufferGeometry, BufferGeometry>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const from = o.geometry as BufferGeometry;
    let to = done.get(from);
    if (!to) {
      to = from.index ? from : mergeVertices(from, 1e-4);
      done.set(from, to);
    }
    o.geometry = to; // a new geometry: the live view may be using the old one
  });
}
