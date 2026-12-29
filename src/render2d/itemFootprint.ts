import { itemDims } from '../catalog/builders';
import { getCatalogItem } from '../catalog/registry';
import { customObjectSize } from '../objects/bounds';
import type { ProjectDoc } from '../state/projectStore';
import type { PlacedItem } from '../types/model';

/** Width and depth of a placed item on the plan, scale applied. */
export function itemFootprint(item: PlacedItem, doc: Pick<ProjectDoc, 'uploadedAssets' | 'customObjects'>): { w: number; d: number } {
  const src = item.source;
  let size: { w: number; d: number } = { w: 0.6, d: 0.6 };
  if (src.kind === 'catalog') {
    const def = getCatalogItem(src.catalogItemId);
    if (def) size = itemDims(def, item);
  } else if (src.kind === 'custom') size = customObjectSize(doc.customObjects.find((c) => c.id === src.customObjectId));
  else size = doc.uploadedAssets.find((a) => a.id === src.assetId)?.footprint ?? size;
  return { w: size.w * item.transform.scale.x, d: size.d * item.transform.scale.z };
}
