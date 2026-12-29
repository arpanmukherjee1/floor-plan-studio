import { describe, expect, it } from 'vitest';
import { exposureFor, meterRoom, outdoorExposure } from './exposure';
import { sunState } from './sunPosition';

describe('exposure', () => {
  it('opens up in dim rooms but keeps them dimmer than bright ones', () => {
    expect(exposureFor(0.05)).toBeGreaterThan(exposureFor(0.5));
    expect(exposureFor(0.05) * 0.05).toBeLessThan(exposureFor(0.5) * 0.5);
  });

  it('is not thrown off by a bright window', () => {
    const px = new Float32Array(400).fill(0.1);
    const plain = meterRoom(px).exposure;
    px.fill(50, 0, 32);
    expect(meterRoom(px).exposure).toBeGreaterThan(plain * 0.8);
  });

  it('cools down a warm room without changing its brightness', () => {
    const px = new Float32Array(400).map((_, i) => [0.5, 0.4, 0.25, 1][i % 4]);
    const [r, g, b] = meterRoom(px).balance;
    expect(r).toBeLessThan(g);
    expect(b).toBeGreaterThan(g);
    expect(b * 0.25).toBeLessThan(r * 0.5); // still warm
  });

  it('does not take a painted wall for coloured light', () => {
    const green = [0.12, 0.2, 0.12, 1];
    const white = [0.6, 0.6, 0.6, 1];
    const px = new Float32Array(400).map((_, i) => (i < 200 ? green : white)[i % 4]);
    for (const gain of meterRoom(px).balance) expect(gain).toBeCloseTo(1, 1);
  });

  it('opens up at dusk without burning out the sky', () => {
    const dusk = sunState(18, 0, 'sunset');
    expect(outdoorExposure(dusk)).toBeGreaterThan(outdoorExposure(sunState(12, 0, 'day')));
    expect(outdoorExposure(dusk) * dusk.skyLevel).toBeLessThan(0.7);
  });
});
