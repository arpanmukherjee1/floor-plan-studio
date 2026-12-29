import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { MaterialDef } from '../../types/model';
import { GROUND_Y } from '../constants';
import { borderPieces } from '../geometry/paving';
import { orient } from '../geometry/polygon';
import { SolidBuilder } from '../mesh/solid';
import { SolidMesh } from '../mesh/SolidMesh';
import { driftWater, underwaterMaterial, waterMaterial } from './poolMaterials';
import type { ZoneProps } from './Zones3D';

const COPING = 0.34; // m wide
const WATER_Y = GROUND_Y - 0.05; // 9 cm below the coping

/** Pale limestone. */
const COPING_STONE: MaterialDef = {
  id: 'site.coping',
  name: 'Pool coping',
  kind: 'pbr',
  flatColor: '#d3ccbf',
  pbr: { baseColor: '#d3ccbf', roughness: 0.8, metalness: 0, textureSet: 'brushed_concrete', tileSize: 1.6, tint: true },
};

/** Sunken basin with tiled walls, stone coping round it and rippled water. `height` is the depth. */
export function PoolZone({ zone, def, quality, night }: ZoneProps) {
  const outline = useMemo(() => orient(zone.boundary), [zone.boundary]);
  const depth = Math.max(0.3, zone.height);
  const { surface, basin } = useMemo(() => {
    const top = new SolidBuilder();
    top.flat(outline, WATER_Y);
    const below = new SolidBuilder();
    const inward = [...outline].reverse();
    below.band(inward, GROUND_Y - depth, inward, WATER_Y);
    below.flat(outline, GROUND_Y - depth);
    return { surface: top.build(), basin: below.build() };
  }, [outline, depth]);
  const time = useRef(0);
  useFrame((_, dt) => driftWater((time.current += Math.min(dt, 0.1))));
  return (
    <>
      {/* no shadows under water: ripples scatter the light, hard edges would look like missing tiles */}
      <mesh geometry={basin} material={underwaterMaterial(def, quality, !!night)} />
      <SolidMesh
        def={def}
        quality={quality}
        castShadow={false}
        deps={[outline]}
        build={(b) => {
          const inward = [...outline].reverse();
          b.band(inward, WATER_Y, inward, GROUND_Y + 0.02);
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
      <mesh geometry={surface} material={waterMaterial(quality)} receiveShadow renderOrder={1} />
    </>
  );
}
