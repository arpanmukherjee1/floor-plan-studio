import { useMemo } from 'react';
import type { Building, MaterialDef, Quality, Site, Vec2 } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { GROUND_Y } from '../constants';
import { floorOutlines, topFloor, wallTop } from '../geometry/buildingOutline';
import { pitchedRoof, type PitchedRoof } from '../geometry/roof';
import { BoardMesh } from '../mesh/BoardMesh';
import { SolidMesh } from '../mesh/SolidMesh';
import { buildDownpipes, buildFlat, buildGutters, buildSoffit, buildTiles, buildTrim, facadeUv } from './roofSolids';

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

interface OutlineProps extends RoofProps {
  outline: Vec2[];
  top: number;
}

function OutlineRoof(props: OutlineProps) {
  const { outline, top } = props;
  const { kind, pitchDeg, overhang } = props.site.roof;
  const roof = useMemo(
    () => (kind === 'gable' || kind === 'hip' ? pitchedRoof(outline, kind, pitchDeg, overhang, top) : null),
    [outline, kind, pitchDeg, overhang, top],
  );
  return roof ? <Pitched {...props} roof={roof} /> : <Flat {...props} />;
}

const METAL = findMaterial([], 'mat.paint.charcoal');
const BALLAST: MaterialDef = { ...findMaterial([], 'mat.ground.gravel')!, id: 'site.ballast', pbr: { ...findMaterial([], 'mat.ground.gravel')!.pbr!, tint: true, baseColor: '#8e8a83' } };

function Flat({ outline, top, site, materials, quality }: OutlineProps) {
  const { overhang } = site.roof;
  const common = { quality, deps: [outline, overhang, top] };
  return (
    <>
      <SolidMesh {...common} def={findMaterial(materials, site.facadeMaterialId)} build={(b) => buildFlat(b, outline, overhang, top, 'parapet')} />
      <BoardMesh {...common} def={findMaterial(materials, 'mat.wood.deck')} build={(board, r) => buildSoffit(board, r, outline, overhang, top)} />
      <SolidMesh
        {...common}
        def={METAL}
        build={(b) => {
          buildFlat(b, outline, overhang, top, 'coping');
          buildDownpipes(b, outline, GROUND_Y, top);
        }}
      />
      <SolidMesh {...common} def={BALLAST} build={(b) => buildFlat(b, outline, overhang, top, 'gravel')} />
    </>
  );
}

function Pitched({ outline, top, site, materials, quality, roof }: OutlineProps & { roof: PitchedRoof }) {
  const common = { quality, deps: [roof] };
  return (
    <>
      <SolidMesh {...common} def={findMaterial(materials, site.roof.materialId)} build={(b) => buildTiles(b, roof)} />
      <SolidMesh {...common} def={findMaterial([], 'mat.paint.white')} build={(b) => buildTrim(b, roof, top)} />
      <SolidMesh {...common} def={findMaterial(materials, site.facadeMaterialId)} build={(b) => roof.gables.forEach((g) => b.face(g, facadeUv(g)))} />
      <SolidMesh
        {...common}
        def={METAL}
        build={(b) => {
          buildGutters(b, roof);
          buildDownpipes(b, outline, GROUND_Y, top);
        }}
      />
    </>
  );
}
