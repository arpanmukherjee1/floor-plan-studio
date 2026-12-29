import { Box3, Mesh, type Group } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getRepository } from '../persistence/repo';

/** GLB models the user uploaded: parsing, measuring and a cache in front of IndexedDB. */

const loader = new GLTFLoader();

export function parseGlb(buffer: ArrayBuffer): Promise<Group> {
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', (gltf) => resolve(gltf.scene), reject);
  });
}

export function measureFootprint(scene: Group): { w: number; d: number; h: number } {
  const b = new Box3().setFromObject(scene);
  return {
    w: Math.max(b.max.x - b.min.x, 0.05),
    h: Math.max(b.max.y - b.min.y, 0.05),
    d: Math.max(b.max.z - b.min.z, 0.05),
  };
}

/** Copy that stands on the floor with its footprint centred on the origin. Shares geometry with the original. */
export function groundedClone(original: Group): Group {
  const s = original.clone(true);
  const b = new Box3().setFromObject(s);
  s.position.x -= (b.min.x + b.max.x) / 2;
  s.position.y -= b.min.y;
  s.position.z -= (b.min.z + b.max.z) / 2;
  s.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
  });
  return s;
}

// --- suspense cache: assetId -> parsed scene ------------------------------------
interface Res {
  status: 'pending' | 'done' | 'error';
  promise: Promise<void>;
  scene?: Group;
  error?: unknown;
}
const cache = new Map<string, Res>();

async function load(assetId: string): Promise<Group> {
  const blob = await getRepository().getAssetBlob(assetId);
  if (!blob) throw new Error(`Asset blob missing: ${assetId}`);
  return parseGlb(await blob.arrayBuffer());
}

/** Suspense hook: returns the cached (shared) scene for an asset; throws while loading. */
export function useAssetScene(assetId: string): Group {
  let r = cache.get(assetId);
  if (!r) {
    const res: Res = { status: 'pending', promise: Promise.resolve() };
    res.promise = load(assetId)
      .then((s) => {
        res.status = 'done';
        res.scene = s;
      })
      .catch((e) => {
        res.status = 'error';
        res.error = e;
      });
    cache.set(assetId, res);
    r = res;
  }
  if (r.status === 'pending') throw r.promise;
  if (r.status === 'error') throw r.error;
  return r.scene as Group;
}

export function invalidateAsset(assetId: string): void {
  cache.delete(assetId);
}

/** Promise-based loader (for export, outside React/Suspense). */
export async function loadAssetSceneAsync(assetId: string): Promise<Group> {
  const r = cache.get(assetId);
  if (r?.status === 'done' && r.scene) return r.scene;
  return load(assetId);
}
