/**
 * Gets the furniture of a floor ready before it is put in the scene. Building the shapes of a house takes seconds;
 * done here in short slices, the page stays alive meanwhile, and downloads and shaders are under way from the start.
 */
import { useEffect, useState } from 'react';
import type { Material } from 'three';
import { buildParts, hasParts } from '../../catalog/builders/buildParts';
import { findMaterial } from '../../catalog/materials';
import { getCatalogItem } from '../../catalog/registry';
import type { MaterialDef, PlacedItem, Quality } from '../../types/model';
import { getMaterial } from '../materials';
import { preloadModel } from './modelLibrary';

const SLICE = 20; // ms

let waiting = 0;
const coming = new Set<Material>();

/** Furniture is still being built and not in the scene yet. */
export const itemsPending = (): boolean => waiting > 0;
/** Materials the furniture that is still being built will have. */
export const materialsComing = (): Iterable<Material> => coming;

const defOf = ({ source }: PlacedItem) => (source.kind === 'catalog' ? getCatalogItem(source.catalogItemId) : undefined);

/** Lets the browser draw, react and receive files. */
const breathe = () =>
  new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(null);
  });

function askFor(items: PlacedItem[], materials: MaterialDef[], quality: Quality): void {
  for (const item of items) {
    const def = defOf(item);
    if (!def) continue;
    for (const id of Object.values({ ...def.defaultMaterials, ...item.materialOverrides })) coming.add(getMaterial(findMaterial(materials, id), quality));
    for (const m of [def.model, ...(def.planted ?? [])]) if (m) preloadModel(m);
  }
}

/** False until the shapes of all items have been built once. Later changes are built as they come. */
export function useItemsReady(items: PlacedItem[], materials: MaterialDef[], quality: Quality): boolean {
  const [ready, setReady] = useState(() => items.every((i) => !defOf(i) || hasParts(defOf(i)!, i.params)));
  useEffect(() => {
    if (ready) return;
    waiting++;
    let live = true;
    void (async () => {
      askFor(items, materials, quality);
      let until = performance.now() + SLICE;
      for (const item of items) {
        const def = defOf(item);
        if (!def || !live) continue;
        buildParts(def, item.params);
        if (performance.now() < until) continue;
        await breathe();
        until = performance.now() + SLICE;
      }
    })()
      .catch((e: unknown) => console.warn('[items]', e)) // shows up again, in its place, when the item is drawn
      .finally(() => live && setReady(true));
    // runs once the furniture is in the scene
    return () => {
      live = false;
      if (!--waiting) coming.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what changes meanwhile is built when it is drawn
  }, [ready]);
  return ready;
}
