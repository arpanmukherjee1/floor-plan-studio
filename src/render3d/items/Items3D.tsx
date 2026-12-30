import { memo, Suspense, useMemo, type ReactNode } from 'react';
import type { CatalogDef } from '../../catalog/defs/types';
import { itemElevation } from '../../catalog/placement';
import { getCatalogItem } from '../../catalog/registry';
import { ObjectAnimator } from '../../animation/objects/ObjectAnimator';
import { mountLift } from '../../objects/bounds';
import { CustomObject3D } from '../../objects/CustomObject3D';
import { useProjectStore } from '../../state/projectStore';
import type { Floor, MaterialDef, PlacedItem, Quality } from '../../types/model';
import { groundedClone, useAssetScene } from '../uploadedAssets';
import { buildItemObject } from './buildItemObject';
import { useItemsReady } from './prepareItems';

/** All furniture of a floor. Lamps only glow here; the light they cast belongs to render3d/lighting. */

interface Props {
  floor: Floor;
  materials: MaterialDef[];
  quality: Quality;
}

export const Items3D = memo(function Items3D({ floor, materials, quality }: Props) {
  const customObjects = useProjectStore((s) => s.doc.customObjects);

  const ready = useItemsReady(floor.items, materials, quality);
  if (!ready) return null;

  const content = (item: PlacedItem): ReactNode => {
    const { source } = item;
    if (source.kind === 'uploaded') return <UploadedItem assetId={source.assetId} />;
    if (source.kind === 'custom') {
      const object = customObjects.find((o) => o.id === source.customObjectId);
      return (
        object && (
          <group position-y={mountLift(object)}>
            <ObjectAnimator object={object}>
              <CustomObject3D object={object} materials={materials} quality={quality} overrides={item.materialOverrides} />
            </ObjectAnimator>
          </group>
        )
      );
    }
    const def = getCatalogItem(source.catalogItemId);
    return def && <CatalogItem def={def} item={item} materials={materials} quality={quality} />;
  };

  return (
    <group>
      {floor.items.map((item) => {
        const { position, rotationY, scale } = item.transform;
        return (
          <group
            key={item.id}
            position={[position.x, itemElevation(item, floor, customObjects), position.z]}
            rotation={[0, -rotationY, 0]}
            scale={[scale.x, scale.y, scale.z]}
            userData={{ ref: { type: 'item', id: item.id } }}
          >
            <Suspense fallback={null}>{content(item)}</Suspense>
          </group>
        );
      })}
    </group>
  );
});

function CatalogItem({ def, item, materials, quality }: { def: CatalogDef; item: PlacedItem; materials: MaterialDef[]; quality: Quality }) {
  const { params, materialOverrides } = item;
  const object = useMemo(
    () => buildItemObject(def, { materials, quality, params, materialOverrides }),
    [def, materials, quality, params, materialOverrides],
  );
  // shared geometry and materials: React must not dispose them
  return <primitive object={object} dispose={null} />;
}

function UploadedItem({ assetId }: { assetId: string }) {
  const original = useAssetScene(assetId);
  const scene = useMemo(() => groundedClone(original), [original]);
  return <primitive object={scene} dispose={null} />;
}
