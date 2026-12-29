import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { buildItemPrims } from '../catalog/builders';
import { getCatalogItem } from '../catalog/registry';
import { texturesReady } from '../render3d/materials';
import { buildShell } from '../render3d/shell/buildShell';
import { shellToObject3D } from '../render3d/shell/toObject3D';
import { loadAssetSceneAsync } from '../render3d/uploadedAssets';
import type { Project } from '../types/model';

function std(color: string, roughness = 0.85, metalness = 0): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness });
}

/** Build a clean THREE scene from the project model (for GLTF export). */
export async function buildExportScene(project: Project): Promise<Group> {
  const root = new Group();
  root.name = project.name || 'FloorPlan';
  const materials = project.materials;

  for (const floor of project.building.floors) {
    const fg = new Group();
    fg.name = floor.name;

    const shell = buildShell(floor, {
      facadeMaterialId: project.site.facadeMaterialId,
      ceiling: false, // open from above, like the dollhouse view
      topSlab: false,
      detail: true,
    });
    const shellGroup = shellToObject3D(shell, materials, 'realistic');
    shellGroup.name = 'Building';
    shellGroup.position.y = floor.elevation;
    fg.add(shellGroup);

    // items
    for (const it of floor.items) {
      const g = new Group();
      g.position.set(it.transform.position.x, floor.elevation + it.transform.position.y, it.transform.position.z);
      g.rotation.y = -it.transform.rotationY;
      g.scale.set(it.transform.scale.x, it.transform.scale.y, it.transform.scale.z);

      if (it.source.kind === 'uploaded') {
        try {
          const scene = (await loadAssetSceneAsync(it.source.assetId)).clone(true);
          const bb = new Box3().setFromObject(scene);
          scene.position.x -= (bb.min.x + bb.max.x) / 2;
          scene.position.y -= bb.min.y;
          scene.position.z -= (bb.min.z + bb.max.z) / 2;
          g.add(scene);
        } catch {
          // skip assets that can't be loaded
        }
      } else if (it.source.kind === 'catalog') {
        const def = getCatalogItem(it.source.catalogItemId);
        if (def) {
          for (const p of buildItemPrims(def, it, materials)) {
            const geo =
              p.geo === 'box'
                ? new BoxGeometry(...p.size)
                : p.geo === 'cyl'
                  ? new CylinderGeometry(p.r2 ?? p.size[0], p.size[0], p.size[1], 24)
                  : new SphereGeometry(p.size[0], 24, 16);
            const mesh = new Mesh(geo, std(p.color, p.rough ?? 0.8, p.metal ?? 0.05));
            mesh.position.set(...p.pos);
            if (p.rot) mesh.rotation.set(...p.rot);
            if (p.scale) mesh.scale.set(...p.scale);
            g.add(mesh);
          }
        }
      }
      fg.add(g);
    }

    root.add(fg);
  }
  await texturesReady();
  return root;
}
