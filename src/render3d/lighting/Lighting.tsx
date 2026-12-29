/**
 * Entry point of the lighting module.
 *  realistic: sky, sun, lamps, baked indirect light and post effects (see the files next to this one)
 *  flat ("Fast"): bright and even, no shadows, no effects
 */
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
  const active = activeFloor && activeFloor.elevation + activeFloor.height;
  const top = covered ? Math.max(0, ...floors.map((f) => f.elevation + f.height)) + 0.05 : (active ?? 0) + 0.02;
  return (
    <>
      <SkyAndSun site={site} floors={floors} covered={covered} />
      <Lamps floors={floors} />
      <LightProbes floor={activeFloor} top={top} />
      <FrameLoop quality="realistic" />
    </>
  );
}
