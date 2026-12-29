/**
 * Decides which grass tufts and far trees are worth tracing: those the camera can see, judged in plan.
 * Heights are ignored on purpose, so what a pool or a high window shows stays complete.
 */
import type { OpenSky } from './openSky';

export interface Viewpoint {
  position: [number, number, number];
  /** Compass angle of the view, atan2(z, x). */
  heading: number;
  /** Half the horizontal angle of view. */
  half: number;
  /** Looking steeply up or down: headings mean little, everything around counts. */
  steep: boolean;
}

/** Room for the camera to move before the scene has to be collected again. */
const SPARE_ANGLE = 0.2; // rad
const SPARE_STEP = 0.6; // m

const turn = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));

/** Test for a round thing on the ground at (x, z) with radius r. */
export function inView(view: Viewpoint, { portals, rooms }: OpenSky): (x: number, z: number, r: number) => boolean {
  const [px, py, pz] = view.position;
  // Angles covered by each window, a little widened, when the camera is indoors.
  const indoors = rooms.some(([a, b]) => px > a[0] && px < b[0] && py > a[1] && py < b[1] && pz > a[2] && pz < b[2]);
  const windows = portals.map(({ center: [cx, , cz], along: [ax, , az], width }) => {
    const reach = width / 2 + SPARE_STEP;
    const a = Math.atan2(cz - az * reach - pz, cx - ax * reach - px);
    const b = Math.atan2(cz + az * reach - pz, cx + ax * reach - px);
    return { middle: Math.atan2(Math.sin(a) + Math.sin(b), Math.cos(a) + Math.cos(b)), half: turn(a - b) / 2 };
  });
  return (x, z, r) => {
    const d = Math.hypot(x - px, z - pz);
    if (d < r + SPARE_STEP) return true;
    const heading = Math.atan2(z - pz, x - px);
    const size = Math.asin(Math.min(1, r / d));
    if (!view.steep && turn(heading - view.heading) > view.half + SPARE_ANGLE + size) return false;
    return !indoors || windows.some((w) => turn(heading - w.middle) <= w.half + size);
  };
}

/** Whether a scene collected for `then` still has everything the camera sees `now`. */
export function stillCovered(then: Viewpoint, now: Viewpoint): boolean {
  const moved = Math.hypot(...now.position.map((v, i) => v - then.position[i]));
  if (moved > SPARE_STEP || now.steep !== then.steep) return false;
  return now.steep || turn(now.heading - then.heading) + now.half <= then.half + SPARE_ANGLE;
}
