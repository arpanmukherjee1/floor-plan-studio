import { BoxGeometry, Group, Mesh, type Object3D } from 'three';
import { buildParts } from '../../catalog/builders/buildParts';
import type { CatalogDef } from '../../catalog/defs/types';
import { itemDims } from '../../catalog/dims';
import { findMaterial } from '../../catalog/materials';
import type { CatalogModel, Id, MaterialDef, PlacedItem, Quality } from '../../types/model';
import { getMaterial, track } from '../materials';
import { modelInstance } from './modelLibrary';
import { applyModelMaterials } from './modelMaterials';

export interface ItemLook {
  materials: MaterialDef[];
  quality: Quality;
  params?: PlacedItem['params'];
  materialOverrides?: Record<string, Id>;
}

/**
 * THE way to get a three.js object for a catalog item: live view, GLB export and thumbnails use it.
 * Local origin is the footprint centre on the floor, front to +Z; wall and ceiling items already hang at
 * their default height. Meshes carry `userData.slot`. Geometry and materials are shared: never dispose them.
 * Scanned models replace a plain box once loaded; `texturesReady()` waits for them.
 */
export function buildItemObject(def: CatalogDef, look: ItemLook): Object3D {
  const root = new Group();
  root.name = def.name;
  const lifted = new Group();
  lifted.position.y = def.mountHeight ?? 0;
  root.add(lifted);
  if (def.model) {
    const { w, d } = itemDims(def, look);
    load(lifted, { ...def.model, size: { w, h: def.model.size.h, d } }, def, look);
  }
  for (const [slot, geometry] of buildParts(def, look.params)) {
    const material = findMaterial(look.materials, look.materialOverrides?.[slot] ?? def.defaultMaterials?.[slot] ?? slot);
    const mesh = new Mesh(geometry, getMaterial(material, look.quality));
    mesh.name = mesh.userData.slot = slot;
    mesh.receiveShadow = true;
    mesh.castShadow = !material?.transparent && !material?.pbr?.emissive;
    lifted.add(mesh);
  }
  for (const plant of def.planted ?? []) {
    const bed = new Group();
    bed.position.y = plant.lift;
    lifted.add(bed);
    load(bed, plant, { ...def, modelSlots: undefined }, look);
  }
  return root;
}

/** Adds a scan to the item once it has loaded. */
function load(target: Group, model: CatalogModel, def: CatalogDef, look: ItemLook): void {
  const { w, h, d } = model.size;
  const placeholder = new Mesh(new BoxGeometry(w * 0.9, h * 0.9, d * 0.9).translate(0, h * 0.45, 0), getMaterial(undefined, look.quality));
  target.add(placeholder);
  track(
    modelInstance(model).then((object) => {
      applyModelMaterials(object, def, look);
      target.remove(placeholder);
      target.add(object);
    }),
  );
}
