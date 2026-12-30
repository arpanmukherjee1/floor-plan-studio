import { describe, expect, it } from 'vitest';
import { demoFrames, seededRandom } from '../testing/demoWalk';
import { extractSurface } from './surfaceNets';
import { ScanRecorder } from './recorder';

describe('ScanRecorder', () => {
  it('goes on from a stored copy as if there had been no break', () => {
    const walk = () => [...demoFrames()].slice(0, 60); // every copy draws the same noise
    let frames = walk();
    const whole = new ScanRecorder('room', null, seededRandom(1));
    frames.forEach((f) => whole.addFrame(f));

    frames = walk();
    const random = seededRandom(1); // carries on across the break, like the frames
    const first = new ScanRecorder('room', null, random);
    frames.slice(0, 30).forEach((f) => first.addFrame(f));
    first.addMarker('door', 'Door', [1, 0, 1]);
    const stored = structuredClone(first.save());
    const second = new ScanRecorder('room', null, random);
    second.restore(stored, { moved: false });
    frames.slice(30).forEach((f) => second.addFrame(f));

    expect(second.fusion.pointCount).toBe(whole.fusion.pointCount);
    expect(second.path).toEqual(whole.path);
    expect(second.markers).toHaveLength(1);
    expect(second.fusion.sightLineCount).toBe(whole.fusion.sightLineCount);
    expect([...second.fusion.coverage]).toEqual([...whole.fusion.coverage]);
    expect(extractSurface(second.fusion).positions).toEqual(extractSurface(whole.fusion).positions);
  }, 20_000);
});
