import { useMemo } from 'react';
import type { Building, MaterialDef, Quality, Site, Vec2 } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { GROUND_Y } from '../constants';
import { floorOutlines, topFloor, wallTop } from '../geometry/buildingOutline';
import { pitchedRoof } from '../geometry/roof';
import { SolidMesh } from '../mesh/SolidMesh';
import { buildDownpipes, buildFlat, buildGutters, buildTiles, buildTrim } from './roofSolids';

interface RoofProps {
  site: Site;
  materials: MaterialDef[];
  quality: Quality;
}

/** The roof over the top floor, one per detached outline. */
export function Roof3D({ building, ...props }: RoofProps & { building: Building }) {
  const floor = topFloor(building);
  const outlines = useMemo(() => (floor ? floorOutlines(floor) : []), [floor]);
  if (!floor || props.site.roof.kind === 'none') return null;
  return (
    <>
      {outlines.map((o, i) => (
        <OutlineRoof key={i} outline={o} top={wallTop(floor)} {...props} />
      ))}
    </>
  );
}

function OutlineRoof({ outline, top, site, materials, quality }: RoofProps & { outline: Vec2[]; top: number }) {
  const { kind, pitchDeg, overhang, materialId } = site.roof;
  const roof = useMemo(
    () => (kind === 'gable' || kind === 'hip' ? pitchedRoof(outline, kind, pitchDeg, overhang, top) : null),
    [outline, kind, pitchDeg, overhang, top],
  );
  const facade = findMaterial(materials, site.facadeMaterialId);
  const metal = findMaterial([], 'mat.paint.charcoal');
  if (!roof) {
    const common = { quality, deps: [outline, overhang, top] };
    return (
      <>
        <SolidMesh {...common} def={facade} build={(b) => buildFlat(b, outline, overhang, top, 'parapet')} />
        <SolidMesh {...common} def={metal} build={(b) => buildFlat(b, outline, overhang, top, 'coping')} />
        <SolidMesh {...common} def={findMaterial([], 'mat.ground.gravel')} build={(b) => buildFlat(b, outline, overhang, top, 'gravel')} />
      </>
    );
  }
  const common = { quality, deps: [roof] };
  return (
    <>
      <SolidMesh {...common} def={findMaterial(materials, materialId)} build={(b) => buildTiles(b, roof)} />
      <SolidMesh {...common} def={findMaterial([], 'mat.paint.white')} build={(b) => buildTrim(b, roof, top)} />
      <SolidMesh {...common} def={facade} build={(b) => roof.gables.forEach((g) => b.face(g, (p) => [Math.abs(g[0].x - g[1].x) > Math.abs(g[0].z - g[1].z) ? p.x : p.z, p.y]))} />
      <SolidMesh
        {...common}
        def={metal}
        build={(b) => {
          buildGutters(b, roof);
          buildDownpipes(b, outline, GROUND_Y, top);
        }}
      />
    </>
  );
}
