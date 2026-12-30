import type { Building, MaterialDef, Quality } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { pointInPolygon } from '../../geometry/roomFaces';
import { wellsOf } from '../../geometry/stairwell';
import { GROUND_Y } from '../constants';
import { floorOutlines, groundOutlines, outlineTop, roofOutlines } from '../geometry/buildingOutline';
import { offsetPolygon } from '../geometry/polygon';
import { SolidMesh } from '../mesh/SolidMesh';

/** Fills the gap between the lawn and the ground floor walls. */
export function Plinth3D({ building, quality }: { building: Building; quality: Quality }) {
  return (
    <SolidMesh
      def={findMaterial([], 'mat.stone.concrete')}
      quality={quality}
      deps={[building]}
      build={(b) => groundOutlines(building).forEach((o) => b.prism(o, GROUND_Y - 0.2, -0.002))}
    />
  );
}

/** Closes the strip between stacked floors, and roofs over parts of a lower floor that stick out. */
export function FloorBands3D({ building, upTo, roofed, facade, quality }: { building: Building; /** separate wings have a roof of their own */ roofed: boolean; /** number of storeys on screen */ upTo: number; facade?: MaterialDef; quality: Quality }) {
  return (
    <SolidMesh
      def={facade}
      quality={quality}
      deps={[building, upTo, roofed]}
      build={(b) => {
        const own = roofed ? roofOutlines(building).map((r) => JSON.stringify(r.outline)) : [];
        building.floors.slice(0, upTo - 1).forEach((f, i) => {
          const next = building.floors[i + 1];
          if (!f.walls.length || !next.walls.length) return;
          for (const o of floorOutlines(f)) {
            if (own.includes(JSON.stringify(o))) continue;
            const y0 = outlineTop(f, o) + 0.004;
            const line = offsetPolygon(o, -0.003); // stays behind a band the shell may draw itself
            if (next.elevation - 0.01 > y0) b.prism(line, y0, next.elevation - 0.01, 0, {}, wellsOf(building, next).floor.filter((h) => h.every((p) => pointInPolygon(p, line))));
          }
        });
      }}
    />
  );
}
