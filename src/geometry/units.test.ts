import { describe, expect, it } from 'vitest';
import {
  formatArea,
  formatLength,
  fromDisplayLength,
  parseLength,
  toDisplayLength,
} from './units';

describe('units: formatLength', () => {
  it('formats metric in meters', () => {
    expect(formatLength(3.45, 'metric')).toBe('3.45 m');
    expect(formatLength(0.1, 'metric')).toBe('0.10 m');
  });

  it('formats imperial in feet/inches', () => {
    expect(formatLength(3.45, 'imperial')).toBe("11' 4\"");
    expect(formatLength(0.3048, 'imperial')).toBe("1'");
    expect(formatLength(0.0254, 'imperial')).toBe('1"');
  });
});

describe('units: parseLength', () => {
  it('parses metric with optional suffix', () => {
    expect(parseLength('3.45', 'metric')).toBeCloseTo(3.45, 5);
    expect(parseLength('3.45m', 'metric')).toBeCloseTo(3.45, 5);
    expect(parseLength('345cm', 'metric')).toBeCloseTo(3.45, 5);
    expect(parseLength('3450mm', 'metric')).toBeCloseTo(3.45, 5);
    expect(parseLength('nonsense', 'metric')).toBeNull();
  });

  it('parses imperial feet/inches', () => {
    expect(parseLength("11' 4\"", 'imperial')).toBeCloseTo(3.4544, 3);
    expect(parseLength("11'", 'imperial')).toBeCloseTo(3.3528, 3);
    expect(parseLength('12', 'imperial')).toBeCloseTo(3.6576, 3); // plain number = feet
  });
});

describe('units: display round-trip', () => {
  it('round-trips metric and imperial', () => {
    expect(fromDisplayLength(toDisplayLength(2.5, 'metric'), 'metric')).toBeCloseTo(2.5, 6);
    expect(fromDisplayLength(toDisplayLength(2.5, 'imperial'), 'imperial')).toBeCloseTo(2.5, 6);
  });
});

describe('units: formatArea', () => {
  it('formats metric and imperial areas', () => {
    expect(formatArea(12.5, 'metric')).toBe('12.50 m²');
    expect(formatArea(10, 'imperial')).toBe('107.6 ft²');
  });
});
