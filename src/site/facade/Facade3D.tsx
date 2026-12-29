import { useMemo } from 'react';
import type { Building, MaterialDef, Quality, Site } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { SurfaceMaterial } from '../../render3d/materials';
import { floorOutlines, groundOutlines, wallTop } from '../geometry/buildingOutline';
import { facadeOpenings } from '../geometry/facadeOpenings';
import { SolidBuilder } from '../mesh/solid';
import { shade } from '../mesh/timber';
import { buildLintel, buildPlinth, buildSurround } from './facadeSolids';

/**
 * What a builder adds outside: a base course, and round the openings whatever suits the facade: soldier
 * courses in brick, slim metal frames on a flat-roofed house, painted bands under a pitched roof.
 */

const render = (id: string, color: string): MaterialDef => ({
  id: `site.${id}`,
  name: 'Render',
  kind: 'pbr',
  flatColor: color,
  pbr: { baseColor: color, roughness: 0.95, metalness: 0, textureSet: 'clay_plaster', tileSize: 1.5, tint: true, normalScale: 0.8 },
});
const PLINTH = render('plinth', '#8b8781');
const BAND = render('band', '#d9d2c4');
const MORTAR = render('mortar', '#b3aca0');
const FRAME_WIDTH = { metal: 0.035, band: 0.1 };

/** Two or three brick colours to match the wall. */
const brickTones = (facade?: MaterialDef) => {
  const c = facade?.id === 'mat.brick.white' ? '#d9d4c9' : '#b5684e';
  return [0.84, 1, 1.12].map((k, i) => render(`brick${i}`, shade(c, k)));
};

interface Piece {
  def?: MaterialDef;
  b: SolidBuilder;
}

export function Facade3D({ site, building, materials, quality }: { site: Site; building: Building; materials: MaterialDef[]; quality: Quality }) {
  const facade = findMaterial(materials, site.facadeMaterialId);
  const flatRoof = site.roof.kind === 'flat' || site.roof.kind === 'none';
  const pieces = useMemo(() => buildPieces(building, facade, flatRoof), [building, facade, flatRoof]);
  return pieces.map(({ def, geometry }, i) => (
    // clicks go through to the wall behind
    <mesh key={i} geometry={geometry} castShadow receiveShadow raycast={() => null}>
      <SurfaceMaterial def={def} quality={quality} />
    </mesh>
  ));
}

function buildPieces(building: Building, facade: MaterialDef | undefined, flatRoof: boolean) {
  const plinth: Piece = { def: PLINTH, b: new SolidBuilder() };
  const metal: Piece = { def: findMaterial([], 'mat.paint.charcoal'), b: new SolidBuilder() };
  const band: Piece = { def: BAND, b: new SolidBuilder() };
  const mortar: Piece = { def: MORTAR, b: new SolidBuilder() };
  const bricks: Piece[] = brickTones(facade).map((def) => ({ def, b: new SolidBuilder() }));
  const brick = !!facade?.id.startsWith('mat.brick');
  const ground = building.floors.find((f) => f.walls.length >= 3);

  for (const floor of building.floors) {
    if (!floor.visible && floor !== ground) continue;
    const openings = facadeOpenings(floor, floorOutlines(floor));
    if (floor === ground) for (const o of groundOutlines(building)) buildPlinth(plinth.b, o, openings, brick ? 0 : flatRoof ? FRAME_WIDTH.metal : FRAME_WIDTH.band);
    for (const o of openings) {
      if (brick) buildLintel(bricks.map((p) => p.b), mortar.b, o, floor.elevation, wallTop(floor));
      else if (flatRoof) buildSurround(metal.b, o, floor.elevation, FRAME_WIDTH.metal, 0.05);
      else buildSurround(band.b, o, floor.elevation, FRAME_WIDTH.band, 0.018);
    }
  }
  return [plinth, metal, band, mortar, ...bricks].filter((p) => !p.b.empty).map((p) => ({ def: p.def, geometry: p.b.build() }));
}
