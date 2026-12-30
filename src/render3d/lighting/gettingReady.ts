/** What a scene needs before its first picture: shaders for all its materials, and textures on the GPU. */
import { HalfFloatType, InstancedMesh, Material, Mesh, Object3D, OrthographicCamera, PlaneGeometry, SkinnedMesh, Texture, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { materialsComing } from '../items/prepareItems';
import { averageMaterial } from './averageColour';
import { standInSample } from './bakeStandIn';

/** What decides about a shader besides the material, see getParameters() in three's WebGLPrograms. */
function kindOf(o: Mesh): string {
  const { attributes, morphAttributes } = o.geometry;
  const instanced = o instanceof InstancedMesh;
  return [instanced, instanced && !!o.instanceColor, instanced && !!o.morphTexture, o instanceof SkinnedMesh, Object.keys(attributes).sort(), attributes.color?.itemSize, Object.keys(morphAttributes)].join('|');
}

/** One mesh for each shader. Asking three.js about every mesh of a house takes seconds. */
function samples(scene: Scene): Object3D[] {
  const known = new Set<string>();
  const out: Object3D[] = [standInSample()];
  const plain = new PlaneGeometry();
  for (const m of materialsComing()) out.push(new Mesh(plain, m));
  scene.traverse((o) => {
    const { material } = o as Mesh;
    if (!material) return;
    if (o instanceof Mesh) {
      const key = `${(Array.isArray(material) ? material : [material]).map((m) => m.id)}|${kindOf(o)}`;
      if (known.has(key)) return;
      known.add(key);
    }
    out.push(o);
  });
  return out;
}

/** Compiles every material at once, in parallel, for the lights and probe grid the scene has now. */
export async function compileMaterials(gl: WebGLRenderer, scene: Scene, camera: Camera): Promise<void> {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType }); // like the effects pipeline: linear output
  const before = gl.getRenderTarget();
  gl.setRenderTarget(target);
  const list = samples(scene);
  const each = (see: (o: Object3D) => void) => list.forEach(see);
  const done = gl.compileAsync({ traverse: each, traverseVisible: () => undefined } as unknown as Object3D, camera, scene);
  gl.setRenderTarget(before);
  await done.finally(() => target.dispose());
}

/** Idle work: puts the next texture of the scene on the GPU. The first picture would otherwise wait for all of them. */
export function textureUploads(gl: WebGLRenderer, scene: Scene): () => boolean {
  const sent = new WeakMap<Texture, number>();
  const seen = new Set<Material>();
  let queue: Texture[] = [];
  const look = () => {
    scene.traverseVisible((o) => {
      const { material } = o as Mesh;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) {
        if (seen.has(m)) continue;
        seen.add(m);
        for (const v of Object.values(m)) if (v instanceof Texture && v.image && v.version && !v.isRenderTargetTexture && sent.get(v) !== v.version) queue.push(v);
      }
    });
  };
  look();
  return () => {
    const t = queue.pop();
    if (!t) return false;
    sent.set(t, t.version);
    gl.initTexture(t);
    return queue.length > 0;
  };
}

/** Draws the shadow maps, which the bake needs too, and nothing else: the camera looks at a spot far from everything. */
export function drawShadows(gl: WebGLRenderer, scene: Scene): void {
  const nowhere = new OrthographicCamera(-0.01, 0.01, 0.01, -0.01, 0.01, 0.02);
  nowhere.position.set(0, 1e5, 0);
  nowhere.updateMatrixWorld();
  const before = gl.getRenderTarget();
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  gl.setRenderTarget(target);
  gl.render(scene, nowhere);
  gl.setRenderTarget(before);
  target.dispose();
}

/**
 * Has the shaders of effects compiled in parallel; when first used they would be compiled one after the other.
 * The passes keep their materials to themselves, so this looks for them. One it misses is compiled at first use.
 */
export function compileEffects(gl: WebGLRenderer, passes: object[]): void {
  const found = new Set<Material>([averageMaterial]);
  const seen = new Set<unknown>();
  const look = (v: unknown, depth: number) => {
    if (!v || typeof v !== 'object' || seen.has(v) || depth > 5) return;
    seen.add(v);
    if (v instanceof Material) return void found.add(v);
    if (v instanceof Mesh) return look(v.material, depth);
    if (v instanceof Object3D || v instanceof Texture || v instanceof WebGLRenderTarget || v === gl || ArrayBuffer.isView(v) || v instanceof Node) return;
    for (const x of v instanceof Map || v instanceof Set ? v.values() : Object.values(v)) look(x, depth + 1);
  };
  look(passes, 0);
  const plane = new PlaneGeometry(2, 2);
  const meshes = [...found].map((m) => new Mesh(plane, m));
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const before = gl.getRenderTarget();
  gl.setRenderTarget(target);
  const holder = new Object3D();
  holder.children = meshes;
  gl.compile(holder, new OrthographicCamera());
  gl.setRenderTarget(before);
  target.dispose();
  plane.dispose();
}
