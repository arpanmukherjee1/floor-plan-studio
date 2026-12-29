import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { downloadBlob, downloadText, slug } from '../../export/fileio';
import { getRepository } from '../../persistence/repo';
import { texturesReady } from '../../render3d/materials';
import { useProjectStore } from '../../state/projectStore';
import type { CustomObject } from '../../types/model';
import { isBuiltin } from '../materials/materialActions';
import { buildObjectGroup } from '../preview/objectGroup';
import { packObject, uploadedTextures } from './objectFile';

/** Download an object: JSON keeps it editable, GLB is for other 3D software. */

export async function exportObjectJson(object: CustomObject): Promise<void> {
  const materials = useProjectStore.getState().doc.materials;
  const used = packObject(object, materials, isBuiltin, {}).materials;
  const textures: Record<string, string> = {};
  for (const id of uploadedTextures(used)) {
    const blob = await getRepository().getAssetBlob(id);
    if (blob) textures[id] = await dataUrl(blob);
  }
  downloadText(`${slug(object.name)}.object.json`, JSON.stringify(packObject(object, materials, isBuiltin, textures)));
}

export async function exportObjectGlb(object: CustomObject): Promise<void> {
  const group = buildObjectGroup(object, useProjectStore.getState().doc.materials);
  await texturesReady();
  const glb = (await new GLTFExporter().parseAsync(group, { binary: true })) as ArrayBuffer;
  downloadBlob(`${slug(object.name)}.glb`, new Blob([glb], { type: 'model/gltf-binary' }));
}

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
