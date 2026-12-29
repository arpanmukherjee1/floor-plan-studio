import { useMemo } from 'react';
import type { MaterialDef, Quality, SiteZone, Vec2 } from '../../types/model';
import { GROUND_Y } from '../constants';
import { SolidBuilder } from '../mesh/solid';
import { groundMaterial } from './groundMaterial';

const RADIUS = 260;

/** The land around the building: one large disc with holes where pools are dug in. */
export function Ground3D({
  def,
  quality,
  center,
  zones,
}: {
  def?: MaterialDef;
  quality: Quality;
  center: Vec2;
  zones: SiteZone[];
}) {
  const geometry = useMemo(() => {
    const b = new SolidBuilder();
    const disc = Array.from({ length: 64 }, (_, i) => ({
      x: center.x + RADIUS * Math.cos((i * Math.PI) / 32),
      y: center.y + RADIUS * Math.sin((i * Math.PI) / 32),
    }));
    const holes = zones.filter((z) => z.kind === 'pool' && z.boundary.length > 2).map((z) => z.boundary);
    b.flat(disc, GROUND_Y, {}, holes);
    return b.build();
  }, [center.x, center.y, zones]);
  return <mesh geometry={geometry} material={groundMaterial(def, quality)} receiveShadow />;
}
