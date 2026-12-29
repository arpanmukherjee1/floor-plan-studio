import { memo, Suspense, useMemo } from 'react';
import { Box3 } from 'three';
import { RoundedBox } from '@react-three/drei';
import { CustomObject3D } from '../../objects/CustomObject3D';
import { useProjectStore } from '../../state/projectStore';
import { buildItemPrims, type Prim } from '../../catalog/builders';
import { getCatalogItem } from '../../catalog/registry';
import type { Floor, MaterialDef, PlacedItem, Quality } from '../../types/model';
import { ColorMaterial } from '../materials3d';
import { useAssetScene } from '../uploadedAssets';

/** Catalog lights that cast a warm point light from their bulb (local coords), realistic only. */
const FIXTURE_LIGHTS: Record<string, { pos: [number, number, number]; intensity: number; distance: number }> = {
  'floor.lamp': { pos: [0, 1.5, 0], intensity: 9, distance: 7 },
  'pendant.light': { pos: [0, 2.0, 0], intensity: 13, distance: 8 },
};

function PrimMesh({ prim, quality }: { prim: Prim; quality: Quality }) {
  const mat = (
    <ColorMaterial
      color={prim.color}
      quality={quality}
      emissiveIntensity={prim.emissiveIntensity}
      roughness={prim.rough}
      metalness={prim.metal}
      tex={prim.tex}
    />
  );
  const common = { position: prim.pos, rotation: prim.rot, scale: prim.scale, castShadow: true, receiveShadow: true };
  // Rounded soft parts (cushions, mattresses, tops) — realistic only; flat keeps raw boxes cheap.
  if (prim.geo === 'box' && prim.radius && quality === 'realistic') {
    const r = Math.min(prim.radius, Math.min(...prim.size) / 2 - 0.002);
    if (r > 0.003) {
      return (
        <RoundedBox args={prim.size} radius={r} smoothness={3} steps={1} {...common}>
          {mat}
        </RoundedBox>
      );
    }
  }
  const seg = quality === 'realistic' ? 24 : 12;
  return (
    <mesh {...common}>
      {prim.geo === 'box' && <boxGeometry args={prim.size} />}
      {prim.geo === 'cyl' && <cylinderGeometry args={[prim.r2 ?? prim.size[0], prim.size[0], prim.size[1], seg]} />}
      {prim.geo === 'sphere' && <sphereGeometry args={[prim.size[0], seg, Math.round(seg * 0.7)]} />}
      {mat}
    </mesh>
  );
}

/** A user-uploaded GLB/GLTF, loaded from IndexedDB, recentered bottom-center on the floor. */
function UploadedItem3D({ item, elevation }: { item: PlacedItem; elevation: number }) {
  const assetId = item.source.kind === 'uploaded' ? item.source.assetId : '';
  const original = useAssetScene(assetId);
  const scene = useMemo(() => {
    const s = original.clone(true);
    const b = new Box3().setFromObject(s);
    s.position.x -= (b.min.x + b.max.x) / 2;
    s.position.y -= b.min.y;
    s.position.z -= (b.min.z + b.max.z) / 2;
    return s;
  }, [original]);
  return (
    <group
      position={[item.transform.position.x, elevation + item.transform.position.y, item.transform.position.z]}
      rotation={[0, -item.transform.rotationY, 0]}
      scale={[item.transform.scale.x, item.transform.scale.y, item.transform.scale.z]}
      userData={{ ref: { type: 'item', id: item.id } }}
    >
      <primitive object={scene} />
    </group>
  );
}

export const Items3D = memo(function Items3D({
  floor,
  materials,
  quality,
}: {
  floor: Floor;
  materials: MaterialDef[];
  quality: Quality;
}) {
  const customObjects = useProjectStore((s) => s.doc.customObjects);
  return (
    <group>
      {floor.items.map((it) => {
        if (it.source.kind === 'uploaded') {
          return (
            <Suspense key={it.id} fallback={null}>
              <UploadedItem3D item={it} elevation={floor.elevation} />
            </Suspense>
          );
        }
        if (it.source.kind === 'custom') {
          const id = it.source.customObjectId;
          const object = customObjects.find((o) => o.id === id);
          return object ? (
            <group
              key={it.id}
              position={[it.transform.position.x, floor.elevation + it.transform.position.y, it.transform.position.z]}
              rotation={[0, -it.transform.rotationY, 0]}
              scale={[it.transform.scale.x, it.transform.scale.y, it.transform.scale.z]}
              userData={{ ref: { type: 'item', id: it.id } }}
            >
              <CustomObject3D object={object} materials={materials} quality={quality} overrides={it.materialOverrides} />
            </group>
          ) : null;
        }
        const def = getCatalogItem(it.source.catalogItemId);
        if (!def) return null;
        const prims = buildItemPrims(def, it, materials);
        const light = quality === 'realistic' ? FIXTURE_LIGHTS[def.id] : undefined;
        return (
          <group
            key={it.id}
            position={[it.transform.position.x, floor.elevation + it.transform.position.y, it.transform.position.z]}
            rotation={[0, -it.transform.rotationY, 0]}
            scale={[it.transform.scale.x, it.transform.scale.y, it.transform.scale.z]}
            userData={{ ref: { type: 'item', id: it.id } }}
          >
            {prims.map((p, i) => (
              <PrimMesh key={i} prim={p} quality={quality} />
            ))}
            {light && (
              <pointLight position={light.pos} color="#ffe0b0" intensity={light.intensity} distance={light.distance} decay={2} />
            )}
          </group>
        );
      })}
    </group>
  );
});
