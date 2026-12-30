import { describe, expect, it } from 'vitest';
import { box, WALL } from '../testing/demoFlat';
import { DEMO_WALK, resumedWalk, seededRandom, toScanSpace, walkFrames, type Walk } from '../testing/demoWalk';
import { DepthFusion } from './depthFusion';
import { Relocator } from './relocate';

/** Scan part of a walk, "close the app", start again with other axes. */
function scanned(walk: Walk, frames: number): { fusion: DepthFusion; at: [number, number] } {
  const fusion = new DepthFusion('room', seededRandom(1));
  let at: [number, number] = [0, 0];
  let n = 0;
  for (const f of walkFrames(walk)) {
    if (n++ >= frames) break;
    fusion.addFrame(f);
    at = [f.pose[12], f.pose[14]];
  }
  return { fusion, at };
}

function find(fusion: DepthFusion, walk: Walk): { matrix: Float32Array | null } {
  const relocator = new Relocator(fusion);
  for (const f of walkFrames(walk, 11)) {
    const matrix = relocator.add(f);
    if (matrix) return { matrix };
  }
  return { matrix: null };
}

const apply = (m: Float32Array, [x, y, z]: number[]) => [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);

describe('finding the phone in a room it scanned before', () => {
  it.each([90, 170, 260])('joins the new axes to the old ones after a break at frame %i', (stop) => {
    const { fusion, at } = scanned(DEMO_WALK, stop);
    const walk = resumedWalk(at);
    const { matrix } = find(fusion, walk);
    expect(matrix).not.toBeNull();
    for (const corner of [[0.2, 0.1, 0.2], [4, 1, 3], [8, 2.4, 4]]) {
      const [a, b] = [apply(matrix!, toScanSpace(corner[0], corner[1], corner[2], walk)), toScanSpace(corner[0], corner[1], corner[2])];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.08);
    }
  }, 20_000);

  it('does not guess in a room that looks the same from both ends', () => {
    const bare = [
      box(-0.1, 0, 0, 2.5, -0.1, 3.1, WALL, 'paint'), box(4, 4.1, 0, 2.5, -0.1, 3.1, WALL, 'paint'),
      box(0, 4, 0, 2.5, -0.1, 0, WALL, 'paint'), box(0, 4, 0, 2.5, 3, 3.1, WALL, 'paint'),
      box(0, 4, -0.1, 0, 0, 3, WALL, 'paint'), box(0, 4, 2.5, 2.6, 0, 3, WALL, 'paint'),
    ];
    const walk: Walk = { boxes: bare, turn: 0.3, stations: [{ x: 2, z: 1.5, from: 0, to: 360 }] };
    const { fusion } = scanned(walk, 80);
    expect(find(fusion, { ...walk, turn: 1.7 }).matrix).toBeNull();
  }, 20_000);

  it('does not take another room for the saved one', () => {
    const { fusion } = scanned({ ...DEMO_WALK, stations: [{ x: 2.6, z: 2.1, from: 180, to: 540 }] }, 80);
    expect(find(fusion, { ...DEMO_WALK, turn: 1, stations: [{ x: 7, z: 2.4, from: 0, to: 360 }] }).matrix).toBeNull();
  }, 20_000);
});
