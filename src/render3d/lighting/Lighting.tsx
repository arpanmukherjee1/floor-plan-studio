/**
 * Entry point of the lighting module.
 *  realistic: sky, sun, lamps, baked indirect light and post effects (see the files next to this one)
 *  flat ("Fast"): bright and even, no shadows, no effects
 */
import { OPEN_CEILING_ID } from '../../catalog/materials';
import { roomHeight } from '../../geometry/roomHeight';
import { floorOutlines } from '../../site/geometry/buildingOutline';
import { pitchedRoof } from '../../site/geometry/roof';
import type { Floor, Quality, Site } from '../../types/model';
import { FrameLoop } from './FrameLoop';
import { Lamps } from './Lamps';
import { LightProbes } from './LightProbes';
import { SkyAndSun } from './SkyAndSun';

export interface LightingProps {
  quality: Quality;
  site: Site;
  /** Floors on screen, and the one being worked on (it gets the baked indirect light). */
  floors: Floor[];
  activeFloor: Floor | undefined;
  /** Ceilings are shown. */
  covered: boolean;
}

const highestRoom = (f: Floor): number => Math.max(...f.rooms.map((r) => roomHeight(r, f)), f.height);
const isOpen = (f: Floor): boolean => f.rooms.some((r) => r.ceilingMaterialId === OPEN_CEILING_ID);

/** Height above the storey's floor up to which its rooms reach: into the roof where there is no ceiling. */
function roofPeak(f: Floor, { roof }: Site): number {
  if (isOpen(f) && roof.kind === 'none') return 0; // a parking deck: up there it is outdoors
  const top = highestRoom(f);
  if (!isOpen(f) || (roof.kind !== 'gable' && roof.kind !== 'hip')) return top;
  const { kind } = roof;
  const peaks = floorOutlines(f).flatMap((o) => pitchedRoof(o, kind, roof.pitchDeg, roof.overhang, top)?.slopes.flatMap((s) => s.points.map((p) => p.y)) ?? []);
  return Math.max(top, ...peaks);
}

export function Lighting({ quality, site, floors, activeFloor, covered }: LightingProps) {
  if (quality === 'flat') {
    return (
      <>
        <ambientLight intensity={2.1} />
        <directionalLight position={[6, 12, 3]} intensity={1.1} />
        <directionalLight position={[-3, -2, -6]} intensity={0.3} />
        <FrameLoop quality="flat" />
      </>
    );
  }
  const active = activeFloor && activeFloor.elevation + highestRoom(activeFloor);
  const top = covered ? Math.max(0, ...floors.map((f) => f.elevation + roofPeak(f, site))) + 0.05 : (active ?? 0) + 0.02;
  // over a hall that is open to its roof, what faces the sky above the eaves is the roof's outside
  const eaves = activeFloor && isOpen(activeFloor) ? activeFloor.elevation + highestRoom(activeFloor) - 0.05 : undefined;
  return (
    <>
      <SkyAndSun site={site} floors={floors} covered={covered} />
      <Lamps floors={floors} />
      <LightProbes floor={activeFloor} top={top} eaves={eaves} />
      <FrameLoop quality="realistic" />
    </>
  );
}
