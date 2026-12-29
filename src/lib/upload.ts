import { getRepository } from '../persistence/repo';
import { measureFootprint, parseGlb } from '../render3d/uploadedAssets';
import { useProjectStore } from '../state/projectStore';
import { validateUploadFile } from '../validation/uploadValidation';
import { newId } from './id';

export interface UploadResult {
  ok: boolean;
  assetId?: string;
  error?: string;
}

/** Validate, measure, store, and register a user-uploaded GLB/GLTF model. */
export async function processUploadFile(file: File): Promise<UploadResult> {
  const v = validateUploadFile(file);
  if (!v.ok) return { ok: false, error: v.error };

  let footprint: { w: number; d: number; h: number } | undefined;
  try {
    const scene = await parseGlb(await file.arrayBuffer());
    footprint = measureFootprint(scene);
  } catch {
    return { ok: false, error: 'Could not read the 3D model (invalid GLB/GLTF)' };
  }

  const id = newId();
  try {
    await getRepository().putAssetBlob(id, file);
  } catch {
    return { ok: false, error: 'Could not store the model (storage full?)' };
  }

  useProjectStore.getState().addUploadedAsset({
    id,
    name: file.name.replace(/\.(glb|gltf)$/i, ''),
    mime: file.type || 'model/gltf-binary',
    byteSize: file.size,
    addedAt: new Date().toISOString(),
    footprint,
  });
  return { ok: true, assetId: id };
}
