import { useMemo } from 'react';
import type { MaterialDef } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { GROUND_Y } from '../constants';
import { borderPieces, laneMarks } from '../geometry/paving';
import { orient, offsetPolygon } from '../geometry/polygon';
import { groundMaterial } from '../ground/groundMaterial';
import { SolidBuilder } from '../mesh/solid';
import { SolidMesh } from '../mesh/SolidMesh';
import type { ZoneProps } from './Zones3D';

/** The asphalt scan is badly cracked. Fine aggregate in the same colour looks freshly laid. */
export const smoothAsphalt = (def?: MaterialDef): MaterialDef | undefined =>
  def?.pbr?.textureSet === 'asphalt_02'
    ? { ...def, pbr: { ...def.pbr, textureSet: 'gravel_floor_02', tint: true, baseColor: '#55534f', roughness: 1, tileSize: 0.8, normalScale: 0.6 } }
    : def;

const KERB = 0.1; // m wide
/** Plain cast concrete, a good deal darker than polished floors. */
const KERBSTONE: MaterialDef = {
  id: 'site.kerb',
  name: 'Kerbstone',
  kind: 'pbr',
  flatColor: '#9a968e',
  pbr: { baseColor: '#9a968e', roughness: 0.95, metalness: 0, textureSet: 'brushed_concrete', tileSize: 1.4, tint: true },
};

/** Patio, path and driveway: a surface framed by flush edging stones. */
export function PavedZone({ zone, def, quality }: ZoneProps) {
  const surfaceDef = useMemo(() => smoothAsphalt(def), [def]);
  const top = GROUND_Y + Math.max(0.01, zone.height);
  const surface = useMemo(() => {
    const b = new SolidBuilder();
    b.flat(offsetPolygon(orient(zone.boundary), -KERB + 0.004), top - 0.004);
    return b.build();
  }, [zone.boundary, top]);
  return (
    <>
      <mesh geometry={surface} material={groundMaterial(surfaceDef, quality)} receiveShadow />
      <SolidMesh
        def={KERBSTONE}
        quality={quality}
        deps={[zone.boundary, top]}
        build={(b) =>
          borderPieces(zone.boundary, -KERB, 0, 0.8).forEach((p, i) => b.prism(p, GROUND_Y - 0.08, top + 0.002, 0.006, { u: i * 0.37, v: i * 0.61 }))
        }
      />
      {zone.kind === 'driveway' && (
        <SolidMesh
          def={findMaterial([], 'mat.paint.white')}
          quality={quality}
          castShadow={false}
          deps={[zone.boundary, top]}
          build={(b) => laneMarks(orient(zone.boundary)).forEach((m) => b.flat(m, top + 0.001))}
        />
      )}
    </>
  );
}
