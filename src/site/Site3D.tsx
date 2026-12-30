import { useMemo } from 'react';
import { findMaterial } from '../catalog/materials';
import { sunState } from '../render3d/lighting/sunPosition';
import { extentSize, projectExtent } from '../structures/extent';
import { useViewStore } from '../state/viewStore';
import type { Building, Floor, MaterialDef, Quality, Site, Vec2 } from '../types/model';
import { groundOutlines, topFloor } from './geometry/buildingOutline';
import { boundsOf, offsetPolygon, orient, pointInPolygon } from './geometry/polygon';
import { isLawn } from './constants';
import { scaleFor, siteScale } from './scale';
import { Facade3D } from './facade/Facade3D';
import { Fences3D } from './fences/Fences3D';
import { Grass3D } from './ground/Grass3D';
import { Ground3D } from './ground/Ground3D';
import { isGrass } from './ground/groundMaterial';
import { Backdrop3D } from './planting/Backdrop3D';
import { FloorBands3D, Plinth3D } from './roof/Plinth3D';
import { Roof3D } from './roof/Roof3D';
import { Zones3D } from './zones/Zones3D';

export interface Site3DProps {
  site: Site;
  building: Building;
  materials: MaterialDef[];
  quality: Quality;
  /** Storeys on screen, bottom up. */
  floors: Floor[];
  /** Roof is hidden in the open dollhouse view and shown in first person, photo mode or on request. */
  showRoof: boolean;
}

/**
 * Outdoors in 3D: ground, zones, fences, planting and the roof.
 *
 * Folder map: geometry/ pure maths (tested) · mesh/ turns outlines into solids · ground/ zones/ fences/
 * planting/ facade/ roof/ the 3D parts · plan2d/ the 2D plan · panel/ the settings · presets.ts gardens ·
 * siteTools.ts drawing and preset actions.
 */
export function Site3D({ site, building, floors, materials, quality, showRoof }: Site3DProps) {
  const ground = findMaterial(materials, site.groundMaterialId);
  const outlines = useMemo(() => groundOutlines(building), [building]);
  // the roof belongs to the top floor, so it only shows together with that floor
  const topVisible = floors.some((f) => f.id === topFloor(building)?.id);

  const shown = useMemo(() => ({ ...building, floors }), [building, floors]);
  const extent = useMemo(() => projectExtent(building.floors, site), [building.floors, site]);
  const size = extentSize(extent);
  const scale = scaleFor(size);
  siteScale.value = scale; // read by the ground, foliage and cameras while drawing

  const center = useMemo(() => {
    if (size > 60 && extent) return { x: (extent.minX + extent.maxX) / 2, y: (extent.minY + extent.maxY) / 2 };
    if (!outlines.length) return { x: 0, y: 0 };
    const b = boundsOf(outlines.flat());
    return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  }, [outlines, extent, size]);
  const grass = useMemo(() => {
    const zones = site.zones.filter((z) => z.boundary.length > 2);
    // pools keep grass off their coping as well
    const hard = zones.filter((z) => !isLawn(z)).map((z) => (z.kind === 'pool' ? offsetPolygon(orient(z.boundary), 0.36) : z.boundary));
    // streets run far out of the plot; grass blades follow the garden, not them
    const garden = zones.map((z) => z.boundary).filter((p) => p.every((q) => Math.hypot(q.x - center.x, q.y - center.y) < 45));
    return { focus: [...outlines, ...garden], blocked: [...outlines, ...hard] };
  }, [outlines, site.zones, center]);
  const clear = useMemo(() => {
    const paved = site.zones.filter((z) => z.boundary.length > 2).map((z) => offsetPolygon(orient(z.boundary), 4));
    return (p: Vec2) => !paved.some((poly) => pointInPolygon(p, poly));
  }, [site.zones]);
  const lawns = useMemo(
    () => site.zones.filter((z) => isLawn(z) && z.boundary.length > 2 && isGrass(findMaterial(materials, z.materialId))),
    [site.zones, materials],
  );

  const night = useMemo(() => sunState(site.timeOfDay, site.northDeg, site.sky).night, [site.timeOfDay, site.northDeg, site.sky]);

  return (
    <group>
      <Ground3D scale={scale} def={ground} quality={quality} center={center} zones={site.zones} />
      {quality === 'realistic' && (isGrass(ground) || lawns.length > 0) && (
        <Grass3D {...grass} zones={lawns} everywhere={isGrass(ground)} />
      )}
      <Backdrop3D reach={size / 2} center={center} clear={clear} quality={quality} />
      <Zones3D zones={site.zones} materials={materials} quality={quality} night={night} />
      <group userData={{ skipBake: true }}>
        <Fences3D fences={site.fences} materials={materials} quality={quality} />
        <group userData={{ stage: 'openings', storey: building.floors.findLastIndex((f) => f.openings.length > 0) }}>
          <Facade3D site={site} building={shown} materials={materials} quality={quality} />
        </group>
      </group>
      {/* `stage`: when it arrives in a film of the construction (animation/films/StageScene.ts) */}
      <group userData={{ stage: 'footings' }}>
        <Plinth3D building={building} quality={quality} />
      </group>
      <group userData={{ stage: 'walls', storey: floors.length - 1 }}>
        {floors.length > 1 && <FloorBands3D building={building} upTo={floors.length} roofed={showRoof && topVisible && site.roof.kind !== 'none'} facade={findMaterial(materials, site.facadeMaterialId)} quality={quality} />}
      </group>
      <group userData={{ stage: 'roof' }}>
        {showRoof && topVisible && <Roof3D site={site} building={building} materials={materials} quality={quality} />}
      </group>
    </group>
  );
}
