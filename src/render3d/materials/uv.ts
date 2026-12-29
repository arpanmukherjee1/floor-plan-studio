import { BufferAttribute, type BufferGeometry } from 'three';

/**
 * Give a geometry UVs in meters by projecting each vertex along its dominant normal axis.
 * Every surface that uses getMaterial() needs this (or already-metric UVs), so a tile is the
 * same size on a skirting board and on a 6 m wall. Non-indexes the geometry where faces meet.
 *
 * @param scale  world scale the mesh is drawn at, when it isn't 1
 * @param grain  axis wood grain / plank length should follow on the side faces
 */
export function metricBoxUV(
  geometry: BufferGeometry,
  scale: readonly [number, number, number] = [1, 1, 1],
  grain: 'x' | 'y' | 'z' = 'x',
): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 3) {
    // project whole triangles, so none is stretched across two axes
    const ax = pos.getX(i) * scale[0], ay = pos.getY(i) * scale[1], az = pos.getZ(i) * scale[2];
    const bx = pos.getX(i + 1) * scale[0] - ax, by = pos.getY(i + 1) * scale[1] - ay, bz = pos.getZ(i + 1) * scale[2] - az;
    const cx = pos.getX(i + 2) * scale[0] - ax, cy = pos.getY(i + 2) * scale[1] - ay, cz = pos.getZ(i + 2) * scale[2] - az;
    const nx = Math.abs(by * cz - bz * cy), ny = Math.abs(bz * cx - bx * cz), nz = Math.abs(bx * cy - by * cx);
    for (let k = 0; k < 3; k++) {
      const x = pos.getX(i + k) * scale[0], y = pos.getY(i + k) * scale[1], z = pos.getZ(i + k) * scale[2];
      let u: number, v: number;
      if (ny >= nx && ny >= nz) [u, v] = grain === 'z' ? [z, x] : [x, z];
      else if (nx >= nz) [u, v] = grain === 'y' ? [y, z] : [z, y];
      else [u, v] = grain === 'y' ? [y, x] : [x, y];
      uv[(i + k) * 2] = u;
      uv[(i + k) * 2 + 1] = v;
    }
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g;
}
