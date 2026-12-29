import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { MeshPhysicalMaterial } from 'three';
import type { MaterialDef } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { getMaterial } from '../../render3d/materials';
import { GROUND_Y } from '../constants';
import { borderPieces } from '../geometry/paving';
import { orient } from '../geometry/polygon';
import { SolidBuilder } from '../mesh/solid';
import { SolidMesh } from '../mesh/SolidMesh';
import { rippleNormals } from './ripples';
import type { ZoneProps } from './Zones3D';

const COPING = 0.34; // m wide
const FREEBOARD = 0.09; // m from coping down to the water

/** Pale limestone. */
const COPING_STONE: MaterialDef = {
  id: 'site.coping',
  name: 'Pool coping',
  kind: 'pbr',
  flatColor: '#d3ccbf',
  pbr: { baseColor: '#d3ccbf', roughness: 0.8, metalness: 0, textureSet: 'brushed_concrete', tileSize: 1.6, tint: true },
};

let water: MeshPhysicalMaterial | null = null;
function waterMaterial(): MeshPhysicalMaterial {
  if (!water) {
    water = getMaterial(findMaterial([], 'mat.water.pool'), 'realistic').clone() as MeshPhysicalMaterial;
    water.normalMap = rippleNormals();
    water.normalScale.setScalar(0.3);
    water.roughness = 0.04;
    water.opacity = 0.5;
    water.color.set('#12839c');
  }
  return water;
}

/** Sunken basin with tiled walls, stone coping round it and rippled water. `height` is the depth. */
export function PoolZone({ zone, def, quality }: ZoneProps) {
  const outline = useMemo(() => orient(zone.boundary), [zone.boundary]);
  const depth = Math.max(0.3, zone.height);
  const surface = useMemo(() => {
    const b = new SolidBuilder();
    b.flat(outline, GROUND_Y + 0.04 - FREEBOARD);
    return b.build();
  }, [outline]);
  const material = quality === 'flat' ? getMaterial(findMaterial([], 'mat.water.pool'), 'flat') : waterMaterial();
  const drift = useRef(0);
  useFrame((_, dt) => {
    drift.current += Math.min(dt, 0.1);
    water?.normalMap?.offset.set(drift.current * 0.012, drift.current * 0.008);
  });
  return (
    <>
      <SolidMesh
        def={def}
        quality={quality}
        castShadow={false}
        deps={[outline, depth]}
        build={(b) => {
          const inward = [...outline].reverse();
          b.band(inward, GROUND_Y - depth, inward, GROUND_Y + 0.02);
          b.flat(outline, GROUND_Y - depth);
        }}
      />
      <SolidMesh
        def={COPING_STONE}
        quality={quality}
        deps={[outline]}
        build={(b) =>
          borderPieces(outline, -0.03, COPING, 0.6, 0.006).forEach((p, i) => {
            b.prism(p, GROUND_Y - 0.02, GROUND_Y + 0.04, 0.012, { u: i * 0.43, v: i * 0.29 });
            b.flat(p, GROUND_Y - 0.02, {}, [], true);
          })
        }
      />
      <mesh geometry={surface} material={material} receiveShadow renderOrder={1} />
    </>
  );
}
