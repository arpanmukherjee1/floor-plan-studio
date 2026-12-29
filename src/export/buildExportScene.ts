import { weld } from './weld';
import { Group } from 'three';
import { wellsOf } from '../geometry/stairwell';
import { texturesReady } from '../render3d/materials';
import { buildShell } from '../render3d/shell/buildShell';
import { shellToObject3D } from '../render3d/shell/toObject3D';
import type { Project } from '../types/model';
import { buildExportItems } from './buildExportItems';
import { buildExportSite } from './buildExportSite';

/** Build a clean THREE scene from the project model (for GLTF export). */
export async function buildExportScene(project: Project): Promise<Group> {
  const root = new Group();
  root.name = project.name || 'FloorPlan';
  const materials = project.materials;

  const roofed = project.site.roof.kind !== 'none';

  for (const floor of project.building.floors) {
    const fg = new Group();
    fg.name = floor.name;

    const shell = buildShell({ ...floor, wells: wellsOf(project.building, floor) }, {
      facadeMaterialId: project.site.facadeMaterialId,
      ceiling: roofed, // without a roof the model stays open from above, like the dollhouse view
      topSlab: false,
      detail: true,
    });
    const shellGroup = shellToObject3D(shell, materials, 'realistic');
    shellGroup.name = 'Building';
    shellGroup.position.y = floor.elevation;
    fg.add(shellGroup);

    for (const item of await buildExportItems(floor, materials, project.customObjects)) fg.add(item);
    root.add(fg);
  }
  root.add(await buildExportSite(project));
  weld(root);
  await texturesReady();
  return root;
}
