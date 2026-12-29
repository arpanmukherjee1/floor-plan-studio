import {
  NeutralToneMapping,
  Box3,
  DirectionalLight,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CatalogDef } from '../../catalog/defs/types';
import { texturesReady } from '../materials';
import { buildItemObject } from './buildItemObject';

/** Small photo studio: one object, soft box light, transparent background. */

const FOV = 26;
const IDLE_MS = 4000;

interface Studio {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  sun: DirectionalLight;
  floor: Mesh;
}

let studio: Studio | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

function openStudio(): Studio {
  clearTimeout(idle);
  if (studio) return studio;
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 0.66;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 1.15;
  pmrem.dispose();
  const sun = new DirectionalLight('#fff4e4', 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.02;
  const floor = new Mesh(new PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.28 }));
  floor.receiveShadow = true;
  scene.add(sun, sun.target, floor);
  studio = { renderer, scene, camera: new PerspectiveCamera(FOV, 1, 0.01, 100), sun, floor };
  return studio;
}

/** Give the GPU memory back once nobody asked for a picture for a while. */
function closeStudioLater(): void {
  clearTimeout(idle);
  idle = setTimeout(() => {
    studio?.renderer.dispose();
    studio?.renderer.forceContextLoss();
    studio = null;
  }, IDLE_MS);
}

/** Point the camera along `view` and back off until the box fills the frame. */
export function frame(camera: PerspectiveCamera, box: Box3, view: Vector3): void {
  const centre = box.getCenter(new Vector3());
  const tan = Math.tan((camera.fov * Math.PI) / 360) * 0.92;
  const corners = Array.from({ length: 8 }, (_, i) =>
    new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z),
  );
  camera.position.copy(centre).add(view);
  camera.lookAt(centre);
  camera.updateMatrixWorld();
  const inverse = camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const local = corners.map((c) => c.applyMatrix4(inverse).add(new Vector3(0, 0, view.length())));
  // centre the silhouette, then take the distance the tightest corner needs
  const mid = (k: 'x' | 'y') => (Math.min(...local.map((c) => c[k])) + Math.max(...local.map((c) => c[k]))) / 2;
  const [mx, my] = [mid('x'), mid('y')];
  const distance = Math.max(...local.map((c) => c.z + Math.max(Math.abs(c.x - mx) / camera.aspect, Math.abs(c.y - my)) / tan));
  camera.position.copy(centre).addScaledVector(view.clone().normalize(), distance);
  camera.translateX(mx);
  camera.translateY(my);
}

/** Picture of a catalog item with its default size and finishes. `turn` spins the camera, radians. */
export async function renderItemThumbnail(
  def: CatalogDef,
  { size = 256, turn = 0.55, materialOverrides = {}, params = {} }: ThumbnailOptions = {},
): Promise<string> {
  const { renderer, scene, camera, sun, floor } = openStudio();
  const object = buildItemObject(def, { materials: [], quality: 'realistic', materialOverrides, params });
  scene.add(object);
  try {
    await texturesReady();
    const box = new Box3().setFromObject(object, true);
    const extent = box.getSize(new Vector3()).length();
    const centre = box.getCenter(new Vector3());
    const lift = def.mount === 'ceiling' ? -0.35 : def.mount === 'wall' ? 0.12 : 0.42;
    frame(camera, box, new Vector3(Math.sin(turn), lift, Math.cos(turn)));

    sun.target.position.copy(centre);
    sun.position.copy(centre).add(new Vector3(-0.7, 1.5, 0.9).multiplyScalar(extent));
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -extent;
    cam.right = cam.top = extent;
    cam.near = 0.01;
    cam.far = extent * 4;
    cam.updateProjectionMatrix();
    floor.position.y = box.min.y - 0.001;
    floor.visible = def.mount !== 'wall' && def.mount !== 'ceiling';

    renderer.setSize(size, size, false);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/webp', 0.9);
  } finally {
    scene.remove(object);
    closeStudioLater();
  }
}

export interface ThumbnailOptions {
  size?: number;
  turn?: number;
  materialOverrides?: Record<string, string>;
  params?: Record<string, number | string | boolean>;
}
