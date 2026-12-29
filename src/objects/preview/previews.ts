import {
  AmbientLight, Box3, Color, DirectionalLight, Group, Mesh, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  Scene, ShadowMaterial, SphereGeometry, Texture, Vector3, WebGLRenderer, type Material,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getMaterial, texturesReady } from '../../render3d/materials';
import type { CustomObject, MaterialDef } from '../../types/model';
import { buildObjectGroup } from './objectGroup';

/**
 * Small still pictures (material balls, object thumbnails) from one shared off-screen renderer.
 * Jobs run one at a time and free their GPU textures, so a page full of swatches stays cheap.
 */

let studio: { gl: WebGLRenderer; scene: Scene; camera: PerspectiveCamera; key: DirectionalLight; floor: Mesh } | null = null;

function getStudio() {
  if (studio) return studio;
  const gl = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  gl.toneMapping = NeutralToneMapping;
  gl.shadowMap.enabled = true;
  const scene = new Scene();
  const pmrem = new PMREMGenerator(gl);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  const key = new DirectionalLight(new Color('#fff4e6'), 2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.radius = 12;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.01;
  const floor = new Mesh(new PlaneGeometry(20, 20), new ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(key, key.target, floor, new AmbientLight('#ffffff', 0.25));
  studio = { gl, scene, camera: new PerspectiveCamera(28, 1, 0.01, 60), key, floor };
  return studio;
}

let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

const cache = new Map<string, Promise<string>>();
/** Same input, same picture. Kept for the session. */
function cached(key: string, job: () => Promise<string>): Promise<string> {
  let hit = cache.get(key);
  if (!hit) {
    hit = enqueue(job);
    cache.set(key, hit);
    hit.catch(() => cache.delete(key));
  }
  return hit;
}

const PICTURE: [number, number] = [400, 300];
const MAPS = ['map', 'normalMap', 'roughnessMap'] as const;

async function shoot(group: Group, size: [number, number], view: [number, number, number], grounded: boolean): Promise<string> {
  await texturesReady();
  // private copies: disposing them frees this renderer's GPU memory and leaves the shared ones alone
  const copies = new Map<Material, Material>();
  group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const shared = o.material as Material;
    if (!copies.has(shared)) {
      const m = shared.clone() as Material & Partial<Record<(typeof MAPS)[number], Texture | null>>;
      for (const k of MAPS) if (m[k]) m[k] = m[k]!.clone();
      copies.set(shared, m);
    }
    o.material = copies.get(shared)!;
  });
  const { gl, scene, camera, key, floor } = getStudio();
  const box = new Box3().setFromObject(group);
  const mid = box.getCenter(new Vector3());
  const radius = box.getSize(new Vector3()).length() / 2;
  const dir = new Vector3(...view).normalize();
  camera.position.copy(mid).addScaledVector(dir, (radius * 1.02) / Math.sin((camera.fov * Math.PI) / 360));
  camera.lookAt(mid);
  key.position.copy(mid).add(new Vector3(-0.5, 1.8, 0.8).multiplyScalar(radius * 2));
  key.target.position.copy(mid);
  const c = key.shadow.camera;
  c.left = c.bottom = -radius * 1.6;
  c.right = c.top = radius * 1.6;
  c.near = 0.01;
  c.far = radius * 8;
  c.updateProjectionMatrix();
  floor.visible = grounded;
  floor.position.y = box.min.y;
  scene.add(group);
  gl.setSize(size[0], size[1], false);
  camera.aspect = size[0] / size[1];
  camera.updateProjectionMatrix();
  gl.render(scene, camera);
  const url = gl.domElement.toDataURL('image/webp', 0.9);
  scene.remove(group);
  for (const m of copies.values()) {
    for (const k of MAPS) (m as unknown as Record<string, Texture | null>)[k]?.dispose();
    m.dispose();
  }
  group.traverse((o) => o instanceof Mesh && o.geometry !== ball && o.geometry.dispose());
  return url;
}

let ball: SphereGeometry | null = null;

/** A 24 cm ball in the material, on a transparent background. */
export function materialPreview(def: MaterialDef, size = 112): Promise<string> {
  return cached(`${size}|${JSON.stringify([def.flatColor, def.opacity, def.transparent, def.category, def.pbr])}`, () => {
    ball ??= ballGeometry();
    const group = new Group();
    group.add(new Mesh(ball, getMaterial(def, 'realistic')));
    return shoot(group, [size, size], [0, 0.12, 1], false);
  });
}

function ballGeometry() {
  const g = new SphereGeometry(0.12, 48, 32);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.75, uv.getY(i) * 0.375); // circumference, pole to pole
  return g;
}

export function objectThumbnail(o: CustomObject, materials: MaterialDef[]): Promise<string> {
  return enqueue(() => shoot(buildObjectGroup(o, materials), PICTURE, [0.75, 0.42, 1], o.mount !== 'ceiling' && o.mount !== 'wall'));
}

/** Library picture of a template, rendered once per session. */
export const templatePreview = (key: string, make: () => { object: CustomObject; materials: MaterialDef[] }): Promise<string> =>
  cached(`template|${key}`, async () => {
    const { object, materials } = make();
    return shoot(buildObjectGroup(object, materials), PICTURE, [0.75, 0.42, 1], true);
  });
