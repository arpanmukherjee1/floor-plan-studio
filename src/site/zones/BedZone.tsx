import { useMemo } from 'react';
import type { MaterialDef } from '../../types/model';
import { GROUND_Y } from '../constants';
import { borderPieces } from '../geometry/paving';
import { offsetPolygon, orient } from '../geometry/polygon';
import { planBed } from '../planting/plantingPlan';
import { Plants3D } from '../planting/Plants3D';
import { SolidMesh } from '../mesh/SolidMesh';
import type { ZoneProps } from './Zones3D';

const EDGE = 0.08; // m wide

const SOIL: MaterialDef = {
  id: 'site.soil',
  name: 'Soil',
  kind: 'pbr',
  category: 'other',
  flatColor: '#4b3a2b',
  pbr: { baseColor: '#4a3727', roughness: 1, metalness: 0, textureSet: 'gravel_floor_02', tileSize: 1.4, tint: true, normalScale: 1.6 },
};

/** Planting bed: edging in the zone's material, slightly mounded soil and plants. `height` is the edge above the lawn. */
export function BedZone({ zone, def, quality }: ZoneProps) {
  const top = GROUND_Y + Math.max(0.02, zone.height);
  const soil = top - Math.min(0.05, zone.height * 0.4);
  const plants = useMemo(() => planBed(zone), [zone]);
  return (
    <>
      <SolidMesh
        def={def}
        quality={quality}
        deps={[zone.boundary, top]}
        build={(b) => borderPieces(zone.boundary, -EDGE, 0, 1).forEach((p, i) => b.prism(p, GROUND_Y - 0.08, top, 0.008, { u: i * 0.37, v: i * 0.61 }))}
      />
      <SolidMesh
        def={SOIL}
        quality={quality}
        castShadow={false}
        deps={[zone.boundary, soil]}
        build={(b) => {
          const rim = offsetPolygon(orient(zone.boundary), -EDGE);
          const crown = offsetPolygon(rim, -0.16);
          b.band(rim, soil, crown, soil + 0.04);
          b.flat(crown, soil + 0.04);
        }}
      />
      <Plants3D plants={plants} y={soil + 0.03} quality={quality} />
    </>
  );
}
