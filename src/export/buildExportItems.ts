import { Group } from 'three';
import { itemElevation } from '../catalog/placement';
import { getCatalogItem } from '../catalog/registry';
import { buildItemObject } from '../render3d/items/buildItemObject';
import { texturesReady } from '../render3d/materials';
import { groundedClone, loadAssetSceneAsync } from '../render3d/uploadedAssets';
import { buildObjectGroup } from '../objects/preview/objectGroup';
import type { CustomObject, Floor, MaterialDef } from '../types/model';

/** Furniture of one floor for the GLB export, with models and textures fully loaded. */
export async function buildExportItems(floor: Floor, materials: MaterialDef[], customObjects: CustomObject[]): Promise<Group[]> {
  const groups: Group[] = [];
  for (const item of floor.items) {
    const { position, rotationY, scale } = item.transform;
    const g = new Group();
    g.position.set(position.x, itemElevation(item, floor), position.z);
    g.rotation.y = -rotationY;
    g.scale.set(scale.x, scale.y, scale.z);
    if (item.source.kind === 'uploaded') {
      const scene = await loadAssetSceneAsync(item.source.assetId).catch(() => null);
      if (scene) g.add(groundedClone(scene));
    } else if (item.source.kind === 'catalog') {
      const def = getCatalogItem(item.source.catalogItemId);
      if (def) g.add(buildItemObject(def, { materials, quality: 'realistic', params: item.params, materialOverrides: item.materialOverrides }));
    } else {
      const { customObjectId } = item.source;
      const object = customObjects.find((o) => o.id === customObjectId);
      if (object) g.add(buildObjectGroup(object, materials, item.materialOverrides));
    }
    g.name = item.name ?? g.children[0]?.name ?? 'Item';
    if (g.children.length) groups.push(g);
  }
  await texturesReady();
  return groups;
}
