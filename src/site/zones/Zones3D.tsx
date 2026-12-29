import type { MaterialDef, Quality, SiteZone } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { BedZone } from './BedZone';
import { DeckZone } from './DeckZone';
import { GravelZone, LawnZone } from './LooseZones';
import { PavedZone } from './PavedZone';
import { PoolZone } from './PoolZone';

export interface ZoneProps {
  zone: SiteZone;
  def?: MaterialDef;
  quality: Quality;
}

const BY_KIND = {
  lawn: LawnZone,
  patio: PavedZone,
  path: PavedZone,
  driveway: PavedZone,
  deck: DeckZone,
  gravel: GravelZone,
  bed: BedZone,
  pool: PoolZone,
} as const;

/** Every outdoor area, each pickable through userData.ref. */
export function Zones3D({ zones, materials, quality }: { zones: SiteZone[]; materials: MaterialDef[]; quality: Quality }) {
  return (
    <>
      {zones.map((zone) => {
        if (zone.boundary.length < 3) return null;
        const Zone = BY_KIND[zone.kind];
        return (
          <group key={zone.id} userData={{ ref: { type: 'zone', id: zone.id }, surface: 'zone' }}>
            <Zone zone={zone} def={findMaterial(materials, zone.materialId)} quality={quality} />
          </group>
        );
      })}
    </>
  );
}
