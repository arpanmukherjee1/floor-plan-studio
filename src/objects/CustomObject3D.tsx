import { useEffect, useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import type { BufferGeometry } from 'three';
import { findMaterial } from '../catalog/materials';
import { getMaterial } from '../render3d/materials';
import { shareCorners } from '../render3d/materials/shareCorners';
import type { CustomObject, CustomPart, Id, MaterialDef, Quality } from '../types/model';
import { buildPart, isSheet } from './buildPart';

export interface CustomObject3DProps {
  object: CustomObject;
  materials: MaterialDef[];
  quality: Quality;
  /** part id -> material id, from the placed item's materialOverrides */
  overrides?: Record<string, Id>;
  onPartClick?: (partId: Id, e: ThreeEvent<MouseEvent>) => void;
}

/** Renders a custom object at its own origin (floor centre). Used by Items3D and the studio viewport. */
export function CustomObject3D({ object, materials, quality, overrides, onPartClick }: CustomObject3DProps) {
  return (
    <group>
      {object.parts.map((p) =>
        p.hidden ? null : (
          <PartMesh key={p.id} part={p} def={findMaterial(materials, overrides?.[p.id] ?? p.materialId)} quality={quality} onClick={onPartClick} />
        ),
      )}
    </group>
  );
}

function PartMesh({ part, def, quality, onClick }: { part: CustomPart; def?: MaterialDef; quality: Quality; onClick?: CustomObject3DProps['onPartClick'] }) {
  const geometry = usePartGeometry(part, def);
  const { position: p, rotation: r } = part;
  const blocksLight = !def?.transparent && !def?.pbr?.emissiveIntensity;
  return (
    <mesh
      geometry={geometry}
      material={getMaterial(def, quality, isSheet(part))}
      position={[p.x, p.y, p.z]}
      rotation={[r.x, r.y, r.z]}
      castShadow={blocksLight}
      receiveShadow
      userData={{ partId: part.id, slot: part.id }}
      onClick={onClick && ((e) => onClick(part.id, e))}
    />
  );
}

/** Rebuilds only when the shape changes, not when the part moves. */
function usePartGeometry(part: CustomPart, def?: MaterialDef): BufferGeometry {
  const { id, shape, size, bevel, subdivision, taper, twist, bend, profile, mesh, wrinkle, texture } = part;
  const [u, v] = textureOffset(id, def);
  const geometry = useMemo(
    () => shareCorners(buildPart({ shape, size, bevel, subdivision, taper, twist, bend, profile, mesh, wrinkle, texture }, [u, v], partSeed(id))),
    [shape, size, bevel, subdivision, taper, twist, bend, profile, mesh, wrinkle, texture, u, v, id],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

/** Number from the part's id, so neighbours differ and reloads don't. */
export function partSeed(partId: Id): number {
  let h = 7;
  for (const c of partId) h = (h * 31 + c.charCodeAt(0)) % 100_003;
  return h;
}

/** Wood parts each start elsewhere in the texture, like boards cut from different planks. */
export function textureOffset(partId: Id, def?: MaterialDef): [number, number] {
  if (def?.category !== 'wood') return [0, 0];
  const h = partSeed(partId);
  return [(h % 317) / 100, (h % 89) / 40];
}
