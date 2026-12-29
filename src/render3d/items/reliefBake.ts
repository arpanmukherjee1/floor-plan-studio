import { BufferAttribute, Vector2, Vector3, type BufferGeometry, type MeshStandardMaterial } from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { imagePixels } from './imagePixels';

const DETAIL = 0.016; // m between samples: enough for folds, tufts and piping

/**
 * Moves a scan's normal and occlusion maps into vertex normals and colours, so the surface can carry a
 * different material (with different UVs) and keep its shape. Expects metres and the scan's own UVs.
 */
export function bakeRelief(geometry: BufferGeometry, scan: MeshStandardMaterial): BufferGeometry {
  const g = new TessellateModifier(DETAIL, 6).modify(geometry);
  const { position, uv, normal } = g.attributes;
  const relief = scan.normalMap && imagePixels(scan.normalMap);
  const occlusion = scan.aoMap && imagePixels(scan.aoMap);
  const colour = new Float32Array(position.count * 3).fill(1);

  const p = [new Vector3(), new Vector3(), new Vector3()];
  const t = [new Vector2(), new Vector2(), new Vector2()];
  const e1 = new Vector3(), e2 = new Vector3(), tangent = new Vector3(), bitangent = new Vector3(), n = new Vector3(), out = new Vector3();
  for (let i = 0; i < position.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      p[k].fromBufferAttribute(position, i + k);
      t[k].fromBufferAttribute(uv as BufferAttribute, i + k);
    }
    e1.subVectors(p[1], p[0]);
    e2.subVectors(p[2], p[0]);
    const [du1, dv1, du2, dv2] = [t[1].x - t[0].x, t[1].y - t[0].y, t[2].x - t[0].x, t[2].y - t[0].y];
    const det = Math.sign(du1 * dv2 - du2 * dv1) || 1;
    // glTF: V runs down the image, and the maps are +Y (up), hence the minus on the bitangent
    tangent.copy(e1).multiplyScalar(dv2 * det).addScaledVector(e2, -dv1 * det).normalize();
    bitangent.copy(e2).multiplyScalar(-du1 * det).addScaledVector(e1, du2 * det).normalize();
    for (let k = 0; k < 3; k++) {
      if (relief) {
        const c = relief.at(t[k].x, t[k].y);
        n.fromBufferAttribute(normal, i + k);
        out.copy(n).multiplyScalar(c[2] / 127.5 - 1)
          .addScaledVector(tangent, c[0] / 127.5 - 1)
          .addScaledVector(bitangent, c[1] / 127.5 - 1)
          .normalize();
        normal.setXYZ(i + k, out.x, out.y, out.z);
      }
      if (occlusion) colour.fill((occlusion.at(t[k].x, t[k].y)[0] / 255) ** 1.4, (i + k) * 3, (i + k) * 3 + 3);
    }
  }
  g.setAttribute('color', new BufferAttribute(colour, 3));
  return g;
}
