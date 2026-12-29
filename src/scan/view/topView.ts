import { Box3, NoToneMapping, OrthographicCamera, Scene, WebGLRenderer, type Object3D } from 'three';

/** Photographs a scan straight from above, for the 2D plan and the review screen. */

export interface TopView {
  image: HTMLCanvasElement;
  /** Area covered, in scan metres after turning by the plan rotation (before the placement offset). */
  x: number;
  y: number;
  width: number;
  height: number;
}

const PIXELS_PER_METRE = 110;
const MAX_SIDE = 2600;

/** @param cut everything above this height (scan space) is left out */
export function renderTopView(object: Object3D, rotation: number, cut: number): TopView {
  const scene = new Scene();
  const turned = object.clone(); // shares geometry and materials
  turned.rotation.y = -rotation;
  scene.add(turned);
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(turned, true);
  const width = Math.max(0.5, box.max.x - box.min.x);
  const height = Math.max(0.5, box.max.z - box.min.z);
  const k = Math.min(PIXELS_PER_METRE, MAX_SIDE / Math.max(width, height));

  const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0, cut - box.min.y + 1);
  camera.position.set((box.min.x + box.max.x) / 2, cut, (box.min.z + box.max.z) / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(camera.position.x, cut - 1, camera.position.z);

  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  try {
    renderer.toneMapping = NoToneMapping;
    renderer.setSize(Math.round(width * k), Math.round(height * k), false);
    renderer.render(scene, camera);
    const image = document.createElement('canvas');
    image.width = renderer.domElement.width;
    image.height = renderer.domElement.height;
    image.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
    return { image, x: box.min.x, y: box.min.z, width, height };
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
