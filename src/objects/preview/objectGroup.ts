import { Group, Mesh } from 'three';
import { findMaterial } from '../../catalog/materials';
import { getMaterial } from '../../render3d/materials';
import type { CustomObject, Id, MaterialDef } from '../../types/model';
import { buildPart, isSheet } from '../buildPart';
import { partSeed, textureOffset } from '../CustomObject3D';

/** Plain three.js group of a custom object, for thumbnails and GLB export (outside React). */
export function buildObjectGroup(object: CustomObject, materials: MaterialDef[], overrides?: Record<string, Id>): Group {
  const group = new Group();
  group.name = object.name;
  for (const p of object.parts) {
    if (p.hidden) continue;
    const def = findMaterial(materials, overrides?.[p.id] ?? p.materialId);
    const mesh = new Mesh(buildPart(p, textureOffset(p.id, def), partSeed(p.id)), getMaterial(def, 'realistic', isSheet(p)));
    mesh.name = p.name;
    mesh.position.set(p.position.x, p.position.y, p.position.z);
    mesh.rotation.set(p.rotation.x, p.rotation.y, p.rotation.z);
    mesh.castShadow = !def?.transparent && !def?.pbr?.emissiveIntensity;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
