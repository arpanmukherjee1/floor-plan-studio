import { useMemo } from 'react';
import type { Building, Floor, Id, MaterialDef, Quality, Site, Vec2 } from '../../types/model';
import { DEFAULT_WALL_MATERIAL_ID, findMaterial, OPEN_CEILING_ID } from '../../catalog/materials';
import { mid } from '../../geometry/vec';
import { GROUND_Y } from '../constants';
import { outlineTop, roofOutlines } from '../geometry/buildingOutline';
import { pointInPolygon } from '../geometry/polygon';
import { pitchedRoof, type PitchedRoof } from '../geometry/roof';
import { BoardMesh } from '../mesh/BoardMesh';
import { SolidMesh } from '../mesh/SolidMesh';
import { buildDownpipes, buildFlat, buildGableLining, buildGutters, buildSoffit, buildTiles, buildTrim, buildUnderside, facadeUv } from './roofSolids';

interface RoofProps {
  site: Site;
  materials: MaterialDef[];
  quality: Quality;
}

/** One roof per detached outline: over the top floor, and over wings of lower ones that nothing stands on. */
export function Roof3D({ building, ...props }: RoofProps & { building: Building }) {
  const { floors } = building;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- outlines depend on the walls alone; furniture moves a lot
  const outlines = useMemo(() => roofOutlines(building).map((o) => ({ ...o, top: outlineTop(o.floor, o.outline) })), floors.map((f) => f.walls));
  if (props.site.roof.kind === 'none') return null;
  return (
    <>
      {outlines.map(({ floor, outline, top }, i) => (
        <OutlineRoof key={i} outline={outline} top={top} lining={openLining(floors.find((f) => f.id === floor.id), outline)} {...props} />
      ))}
    </>
  );
}

/** Finish of the walls under a roof that is seen from inside; undefined where rooms have ceilings. */
function openLining(floor: Floor | undefined, outline: Vec2[]): Lining | undefined {
  const rooms = floor?.rooms.filter((r) => r.boundary.some((p) => pointInPolygon(p, outline))) ?? [];
  if (!floor || !rooms.length || !rooms.some((r) => r.ceilingMaterialId === OPEN_CEILING_ID)) return undefined;
  const wall = floor.walls.find((w) => pointInPolygon(mid(w.start, w.end), outline));
  return { materialId: wall?.leftMaterialId ?? DEFAULT_WALL_MATERIAL_ID, depth: wall?.thickness ?? 0.2 };
}

interface Lining {
  materialId: Id;
  depth: number;
}

interface OutlineProps extends RoofProps {
  outline: Vec2[];
  top: number;
  lining?: Lining;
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

const SHEET = /^mat\.(sheet|metal|steel|glass)/;
const METAL = findMaterial([], 'mat.paint.charcoal');
const BALLAST: MaterialDef = { ...findMaterial([], 'mat.ground.gravel')!, id: 'site.ballast', pbr: { ...findMaterial([], 'mat.ground.gravel')!.pbr!, tint: true, baseColor: '#8e8a83' } };

function Flat({ outline, top, lining, site, materials, quality }: OutlineProps) {
  const { overhang } = site.roof;
  const metal = SHEET.test(site.roof.materialId);
  const common = { quality, deps: [outline, overhang, top] };
  return (
    <>
      <SolidMesh {...common} def={findMaterial(materials, site.facadeMaterialId)} build={(b) => buildFlat(b, outline, overhang, top, 'parapet')} />
      {overhang > 0.1 && <BoardMesh {...common} def={findMaterial(materials, 'mat.wood.deck')} build={(board, r) => buildSoffit(board, r, outline, overhang, top)} />}
      <SolidMesh
        {...common}
        def={METAL}
        build={(b) => {
          buildFlat(b, outline, overhang, top, 'coping');
          buildDownpipes(b, outline, GROUND_Y, top);
        }}
      />
      <SolidMesh {...common} def={metal ? findMaterial(materials, site.roof.materialId) : BALLAST} build={(b) => buildFlat(b, outline, overhang, top, 'gravel')} />
      {lining && <SolidMesh {...common} def={findMaterial(materials, lining.materialId)} build={(b) => b.flat(outline, top + 0.02, {}, [], true)} />}
    </>
  );
}

function Pitched({ outline, top, lining, site, materials, quality, roof }: OutlineProps & { roof: PitchedRoof }) {
  const sheets = SHEET.test(site.roof.materialId);
  const def = findMaterial(materials, site.roof.materialId);
  const clear = !!def?.transparent;
  const facade = findMaterial(materials, site.facadeMaterialId);
  const inner = findMaterial(materials, lining?.materialId);
  const common = { quality, deps: [roof, sheets, lining?.depth, lining ? site.roof.overhang : undefined] };
  return (
    <>
      <SolidMesh {...common} def={def} castShadow={!clear} build={(b) => buildTiles(b, roof, sheets)} />
      <SolidMesh {...common} def={findMaterial([], 'mat.paint.white')} build={(b) => buildTrim(b, roof, top, lining && site.roof.overhang)} />
      {lining && <SolidMesh {...common} def={clear ? def : inner} castShadow={!clear} build={(b) => buildUnderside(b, roof)} />}
      {lining && <SolidMesh {...common} def={inner} castShadow={!inner?.transparent} build={(b) => buildGableLining(b, roof, lining.depth)} />}
      <SolidMesh {...common} def={facade} castShadow={!facade?.transparent} build={(b) => roof.gables.forEach((g) => b.face(g, facadeUv(g)))} />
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
