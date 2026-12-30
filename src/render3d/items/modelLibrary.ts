import { Box3, Group, MathUtils, Mesh, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CatalogModel } from '../../types/model';
import { assetUrl } from '../materials';

/**
 * Loads the scanned models in public/assets/models. Each file is parsed once; `instance` returns
 * light clones that share geometry and materials, so never mutate either.
 */

const loader = new GLTFLoader();
const files = new Map<string, Promise<Group>>();

function loadFile(name: string): Promise<Group> {
  let p = files.get(name);
  if (!p) {
    p = loader.loadAsync(assetUrl(`models/${name}/${name}.gltf`)).then((gltf) => {
      gltf.scene.traverse((o) => {
        if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
      });
      return gltf.scene;
    });
    files.set(name, p);
    p.catch(() => files.delete(name));
  }
  return p;
}

/** Starts the download early. */
export const preloadModel = (m: CatalogModel): void => void loadFile(m.model).catch(() => undefined);

/** The model at its real size: footprint centred on the origin, standing on y = 0, front facing +Z. */
export async function modelInstance(m: CatalogModel): Promise<Object3D> {
  const scene = await loadFile(m.model);
  const picked = new Group();
  for (const node of scene.children) if (!m.nodes || m.nodes.includes(node.name)) picked.add(node.clone(true));
  picked.rotation.y = m.yaw ?? 0;

  const box = new Box3().setFromObject(picked, true);
  const fitted = new Group();
  fitted.add(picked);
  picked.position.set(-MathUtils.lerp(box.min.x, box.max.x, 0.5), -box.min.y, -MathUtils.lerp(box.min.z, box.max.z, 0.5));
  fitted.scale.set(
    m.size.w / (box.max.x - box.min.x),
    m.size.h / (box.max.y - box.min.y),
    m.size.d / (box.max.z - box.min.z),
  );
  return fitted;
}
