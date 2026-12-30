/**
 * A cheap fingerprint of everything visible in the scene. Lets shadows, light probes, the photo renderer
 * and the frame loop notice any change, whichever module made it, without being told.
 */
import { Matrix4, type Light, type Material, type Mesh, type Object3D } from 'three';

const f = new Float32Array(1);
const u = new Uint32Array(f.buffer);

export interface SceneSignature {
  /** Everything that affects light: geometry, placement, finishes, lights. */
  content: number;
  /** The above plus helpers such as selection outlines. */
  view: number;
  /** Which lamps have a real light: changes as the viewer walks, though the scene does not (see lampPool.ts). */
  pool: number;
}

export function sceneSignature(root: Object3D): SceneSignature {
  let content = 17;
  let view = 17;
  let pool = 17;
  let helper = 0;
  const mix = (n: number) => {
    if (helper) view = (Math.imul(view, 31) + n) | 0;
    else content = (Math.imul(content, 31) + n) | 0;
  };
  const mixFloat = (n: number) => {
    f[0] = n;
    mix(u[0]);
  };
  const mixMaterial = (m: Material) => {
    mix(m.id);
    mix(m.version);
    mixFloat(m.opacity);
    const c = m as Material & { color?: { getHex(): number }; emissive?: { getHex(): number }; emissiveIntensity?: number };
    if (c.color?.getHex) mix(c.color.getHex());
    if (c.emissive?.getHex) mix(c.emissive.getHex() + Math.round((c.emissiveIntensity ?? 0) * 100));
  };
  /** `rest`: where the parent stands when nothing moves. Only set inside things that move by themselves. */
  const visit = (o: Object3D, rest?: Matrix4) => {
    if (!o.visible) return;
    // An animation must not look like an edit, so count the place it started from (see animation/objects/movers.ts).
    const still = rest || o.userData.animated ? new Matrix4().compose(o.position, o.quaternion, o.scale).premultiply(rest ?? o.parent!.matrixWorld) : undefined;
    const isHelper = !!o.userData.helper;
    if (isHelper) helper++;
    const mesh = o as Mesh;
    const light = o as Light;
    if (typeof o.userData.signature === 'string') for (let i = 0; i < o.userData.signature.length; i++) mix(o.userData.signature.charCodeAt(i));
    if (mesh.isMesh || (o as { isLine?: boolean }).isLine || (o as { isSprite?: boolean }).isSprite) {
      // Plants swap in a coarser shape when the camera steps back; that is no change of the scene.
      mix(mesh.userData.lod ? 0 : (mesh.geometry?.id ?? 0));
      const e = (still ?? o.matrixWorld).elements;
      for (let i = 0; i < 15; i++) if (i % 4 !== 3) mixFloat(e[i]);
      if (Array.isArray(mesh.material)) mesh.material.forEach(mixMaterial);
      else if (mesh.material) mixMaterial(mesh.material);
    } else if (o.userData.pool) {
      f[0] = light.intensity + o.position.x * 7 + o.position.y * 31 + o.position.z * 127;
      pool = (Math.imul(pool, 31) + u[0]) | 0;
    } else if (light.isLight && !('isLightProbeGrid' in light)) {
      mixFloat(light.intensity);
      mix(light.color.getHex());
      for (let i = 12; i < 15; i++) mixFloat(o.matrixWorld.elements[i]);
    }
    for (const c of o.children) visit(c, still);
    if (isHelper) helper--;
  };
  visit(root);
  return { content, pool, view: (Math.imul(view, 31) + content) | 0 };
}
