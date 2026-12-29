import { Box3, type Group, type Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getRepository } from '../../persistence/repo';
import type { Id } from '../../types/model';
import { renderTopView, type TopView } from './topView';

/** Loads scan meshes for display and keeps them, and their top views, for as long as the app is open. */

export async function loadScanObject(blob: Blob): Promise<Group> {
  const { scene } = await new GLTFLoader().parseAsync(await blob.arrayBuffer(), '');
  scene.traverse((o) => {
    o.userData.helper = true; // photo mode leaves the reference mesh out
    (o as Mesh).castShadow = false;
  });
  return scene;
}

const objects = new Map<Id, Promise<Group>>();
const views = new Map<string, Promise<TopView>>();

export function storedScanObject(assetId: Id): Promise<Group> {
  return remember(objects, assetId, async () => {
    const blob = await getRepository().getAssetBlob(assetId);
    if (!blob) throw new Error('The scan of this floor is not stored in this browser');
    return loadScanObject(blob);
  });
}

/** Seen from above, turned by the plan rotation of the scan. */
export function storedTopView(assetId: Id, rotation: number): Promise<TopView> {
  return remember(views, `${assetId}|${rotation}`, async () => {
    const object = await storedScanObject(assetId);
    return renderTopView(object, rotation, cutHeight(object));
  });
}

function remember<T>(cache: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  let p = cache.get(key);
  if (!p) {
    p = make();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

/** Just below the top of the scan, so a ceiling never hides the room. */
export function cutHeight(object: Group): number {
  const { min, max } = new Box3().setFromObject(object);
  return Math.min(max.y - 0.15, min.y + 2.35);
}
