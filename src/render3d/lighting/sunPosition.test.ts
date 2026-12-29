import { describe, expect, it } from 'vitest';
import { solarAngles, sunState } from './sunPosition';

describe('sun position', () => {
  it('is highest at noon in the south, east in the morning, west in the evening', () => {
    expect(solarAngles(12).azimuth).toBeCloseTo(180, 0);
    expect(solarAngles(12).elevation).toBeCloseTo(65, 0);
    expect(solarAngles(8).azimuth).toBeLessThan(180);
    expect(solarAngles(17).azimuth).toBeGreaterThan(180);
    expect(solarAngles(0).elevation).toBeLessThan(0);
  });

  it('shines from +Z at noon when north is plan -Y, and turns with northDeg', () => {
    expect(sunState(12, 0, 'day').direction[2]).toBeGreaterThan(0.3);
    expect(sunState(12, 90, 'day').direction[0]).toBeLessThan(-0.3);
  });

  it('gets warmer and weaker towards the horizon', () => {
    const noon = sunState(12, 0, 'day');
    const late = sunState(18.2, 0, 'day');
    expect(late.irradiance).toBeLessThan(noon.irradiance);
    expect(late.color[2] / late.color[0]).toBeLessThan(noon.color[2] / noon.color[0]);
    expect(late.skyLevel).toBeLessThan(noon.skyLevel);
  });

  it('switches to moonlight at night and keeps a sunset sun low', () => {
    expect(sunState(23, 0, 'day').night).toBe(true);
    expect(sunState(13, 0, 'night').night).toBe(true);
    expect(sunState(13, 0, 'sunset').elevation).toBeLessThan(10);
  });
});
