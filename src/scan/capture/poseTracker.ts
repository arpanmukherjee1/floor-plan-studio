import { multiply, type Mat4 } from './matrix';

/**
 * Decides which camera poses are good enough to add to the scan. Tracking gets lost (a blank wall, a dark
 * hallway, the phone in a pocket) and the first poses afterwards are still settling; fusing them would leave a
 * second, shifted copy of the room.
 */

/** finding = tracking works, but the phone has not yet recognised the saved part of the room. */
export type Tracking = 'ok' | 'lost' | 'no-depth' | 'finding';

const SETTLE_MS = 400;
const JUMP = 0.35; // m between two frames: nobody walks that fast, the phone has corrected itself
const PAUSE_MS = 500; // longer gaps between frames mean the page was hidden or the phone was busy

export class PoseTracker {
  private origin: Mat4 | null = null;
  private steadySince = -Infinity;
  private last: { time: number; x: number; y: number; z: number } | null = null;

  /** Camera pose in the space the scan started in, and whether depth seen from it can be trusted. */
  follow(time: number, matrix: Mat4, emulated: boolean): { pose: Mat4; steady: boolean } {
    const pose = this.origin ? multiply(this.origin, matrix) : matrix;
    const [x, y, z] = [pose[12], pose[13], pose[14]];
    const was = this.last;
    const upset = emulated || !!(was && (time - was.time > PAUSE_MS || Math.hypot(x - was.x, y - was.y, z - was.z) > JUMP));
    this.last = { time, x, y, z };
    if (upset) this.steadySince = time + SETTLE_MS;
    return { pose, steady: time >= this.steadySince };
  }

  /** No pose at all this frame. */
  lose(time: number): void {
    this.steadySince = time + SETTLE_MS;
  }

  /**
   * The browser moved the origin. `change` is the new origin seen from the old one; without it nothing scanned
   * from here on can be joined to what came before, and false is returned.
   */
  rebase(change: Mat4 | undefined): boolean {
    if (!change) return false;
    this.origin = this.origin ? multiply(this.origin, change) : Float32Array.from(change);
    this.last = null;
    return true;
  }
}
