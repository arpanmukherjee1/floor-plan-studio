import { Group, Mesh } from 'three';
import { findMaterial } from '../../catalog/materials';
import type { MaterialDef, Quality } from '../../types/model';
import { getMaterial } from '../materials';
import type { ShellNode } from './types';

/** Shell nodes as plain three.js objects, for exports. The live view renders the same nodes with React. */
export function shellToObject3D(nodes: ShellNode[], materials: MaterialDef[], quality: Quality): Group {
  const root = new Group();
  for (const node of nodes) {
    const group = new Group();
    group.name = `${node.ref.type} ${node.ref.id.slice(0, 8)}`;
    group.position.set(...node.position);
    group.rotation.y = node.rotationY;
    group.userData.ref = node.ref;
    for (const part of [node, ...(node.leaves ?? [])].flatMap((n) => n.parts)) {
      const mesh = new Mesh(part.geometry, getMaterial(findMaterial(materials, part.materialId), quality));
      if (part.surface) mesh.userData.surface = part.surface;
      mesh.castShadow = part.castShadow;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    root.add(group);
  }
  return root;
}
