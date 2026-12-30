import type { DepthFusion } from './depthFusion';
import type { Tracking } from './poseTracker';

/** What to tell the person holding the phone, based on what has been seen so far. */

export interface Guidance {
  message: string;
  floor: boolean;
  walls: boolean;
  ceiling: boolean;
}

export interface CaptureStatus {
  tracking: Tracking;
  distance: number;
}

const CELL = 0.01; // m² per map cell

export function guidance({ seen, pointCount, full }: DepthFusion, { tracking, distance }: CaptureStatus): Guidance {
  const floorArea = seen.floor.size * CELL;
  const floor = floorArea > 4;
  // outline cells: a 4 m wall covers about 40 of them, noise doubles that
  const walls = seen.wall.size > 260;
  const ceiling = seen.ceiling.size * CELL > Math.max(2, floorArea * 0.3);
  const message = tracking === 'finding'
    ? 'Finding where you left off. Turn slowly and show the part you already scanned, furniture and corners too.'
    : tracking === 'lost'
    ? pointCount ? 'Lost track of the room. Go back to a spot you already scanned.' : 'Move the phone slowly from side to side.'
    : tracking === 'no-depth'
    ? 'This phone sends no depth readings. Scan with another app and open its file instead.'
    : full
      ? 'The scan is full. Tap Finish.'
      : pointCount < 3000
        ? 'Move the phone slowly from side to side.'
        : distance > 0 && distance < 0.4
          ? 'Too close. Step back a little.'
          : !floor
            ? 'Point at the floor and sweep across the room.'
            : !walls
              ? 'Follow the walls, about two metres away from them.'
              : !ceiling
                ? 'Look up along the tops of the walls. That line places them best.'
                : 'Good. Cover the corners, mark doors that are shut, then finish.';
  return { message, floor, walls, ceiling };
}
