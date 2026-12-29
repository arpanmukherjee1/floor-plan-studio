import { Mesh, type MeshStandardMaterial } from 'three';
import { newId } from '../../lib/id';
import { getRepository } from '../../persistence/repo';
import { parseGlb } from '../../render3d/uploadedAssets';
import type { CustomPart, MaterialDef } from '../../types/model';
import { VertexPool, cleanLoop } from '../geometry/surface';
import { meshPart } from '../model/partFactory';
import { centreFootprint, dropToFloor } from '../model/partOps';
import { createObject } from '../state/objectActions';
import { unpackObject } from './objectFile';

const MAX_TRIANGLES = 30_000;

/** Open an object exported as JSON, or turn a light GLB into editable mesh parts. Throws with a message for the user. */
export async function importObjectFile(file: File): Promise<void> {
  if (/\.glb$/i.test(file.name)) return importGlb(file);
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('This is not an Object Studio file');
  }
  const { object, materials, textures } = unpackObject(data);
  for (const [id, url] of Object.entries(textures)) {
    if (!url.startsWith('data:image/')) throw new Error('The object file is damaged');
    await getRepository().putAssetBlob(id, await (await fetch(url)).blob());
  }
  createObject(object, materials);
}

/** One part per mesh, in the material's colour. Photo textures don't carry over: cages have no UVs of their own. */
async function importGlb(file: File): Promise<void> {
  const scene = await parseGlb(await file.arrayBuffer()).catch(() => {
    throw new Error('This model could not be read');
  });
  scene.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  scene.traverse((o) => o instanceof Mesh && meshes.push(o));
  const triangles = meshes.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
  if (!meshes.length) throw new Error('This file has no model in it');
  if (triangles > MAX_TRIANGLES) throw new Error('This model is too detailed to edit. Upload it in the Design view catalog instead.');

  const materials: MaterialDef[] = [];
  const byColour = new Map<string, string>();
  const parts: CustomPart[] = meshes.map((mesh, i) => {
    const src = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshStandardMaterial;
    const baseColor = `#${src.color?.getHexString() ?? 'cccccc'}`;
    const key = [baseColor, src.roughness, src.metalness].join();
    if (!byColour.has(key)) {
      const id = newId();
      byColour.set(key, id);
      materials.push({ id, name: src.name || `Imported ${byColour.size}`, kind: 'pbr', category: 'other', flatColor: baseColor, pbr: { baseColor, roughness: src.roughness ?? 0.7, metalness: src.metalness ?? 0 } });
    }
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const pos = g.attributes.position;
    const pool = new VertexPool();
    const at = (k: number) => {
      const v = g.index ? g.index.getX(k) : k;
      return pool.add(pos.getX(v), pos.getY(v), pos.getZ(v));
    };
    const faces: number[][] = [];
    for (let k = 0; k < (g.index?.count ?? pos.count); k += 3) {
      const clean = cleanLoop([at(k), at(k + 1), at(k + 2)]);
      if (clean) faces.push(clean.loop);
    }
    return meshPart({ positions: pool.positions, faces }, { name: mesh.name || `Part ${i + 1}`, mat: byColour.get(key)!, sub: 0 });
  });
  createObject({ id: newId(), name: file.name.replace(/\.glb$/i, ''), mount: 'floor', parts: centreFootprint(dropToFloor(parts)) }, materials);
}
