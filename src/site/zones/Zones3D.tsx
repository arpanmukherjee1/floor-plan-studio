import type { MaterialDef, Quality, SiteZone } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { BedZone } from './BedZone';
import { DeckZone } from './DeckZone';
import { CourtZone, GravelZone, LawnZone, PitchZone } from './LooseZones';
import { PavedZone } from './PavedZone';
import { PoolZone } from './PoolZone';

export interface ZoneProps {
  zone: SiteZone;
  def?: MaterialDef;
  quality: Quality;
  /** Dark outside: pool lights are on. */
  night?: boolean;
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
  pitch: PitchZone,
  court: CourtZone,
  road: PavedZone,
} as const;

/** Every outdoor area, each pickable through userData.ref. */
export function Zones3D({ zones, materials, quality, night }: { zones: SiteZone[]; materials: MaterialDef[]; quality: Quality; night: boolean }) {
  return (
    <>
      {zones.map((zone) => {
        if (zone.boundary.length < 3) return null;
        const Zone = BY_KIND[zone.kind];
        return (
          <group key={zone.id} userData={{ ref: { type: 'zone', id: zone.id }, surface: 'zone' }}>
            <Zone zone={zone} def={findMaterial(materials, zone.materialId)} quality={quality} night={night} />
          </group>
        );
      })}
    </>
  );
}
