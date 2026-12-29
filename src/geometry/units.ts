import type { Units } from '../types/model';

/**
 * Unit conversion + formatting. The model stores meters; this module converts to/from
 * the user's chosen display units. Only the UI calls these — geometry stays in meters.
 */

const M_PER_FT = 0.3048;
const M_PER_IN = 0.0254;
const SQM_PER_SQFT = 0.09290304;

/** Format a length (meters) as a label string in the active units. */
export function formatLength(m: number, units: Units): string {
  if (!isFinite(m)) return '—';
  if (units === 'imperial') return formatFeetInches(m);
  // metric: meters with 2 decimals
  return `${m.toFixed(2)} m`;
}

/** Compact length label (no trailing unit when space is tight, e.g. on-canvas). */
export function formatLengthCompact(m: number, units: Units): string {
  if (!isFinite(m)) return '—';
  if (units === 'imperial') return formatFeetInches(m);
  return `${m.toFixed(2)}m`;
}

function formatFeetInches(m: number): string {
  const totalInches = m / M_PER_IN;
  let ft = Math.floor(totalInches / 12);
  let inch = Math.round(totalInches - ft * 12);
  if (inch === 12) {
    ft += 1;
    inch = 0;
  }
  if (ft > 0 && inch > 0) return `${ft}' ${inch}"`;
  if (ft > 0) return `${ft}'`;
  return `${inch}"`;
}

/** Format an area (square meters) in the active units. */
export function formatArea(sqm: number, units: Units): string {
  if (!isFinite(sqm)) return '—';
  if (units === 'imperial') return `${(sqm / SQM_PER_SQFT).toFixed(1)} ft²`;
  return `${sqm.toFixed(2)} m²`;
}

/** Suffix for the primary length unit. */
export function lengthUnitSuffix(units: Units): string {
  return units === 'imperial' ? 'ft' : 'm';
}

/** Convert meters to a numeric value in the display unit (m or ft) for number inputs. */
export function toDisplayLength(m: number, units: Units): number {
  return units === 'imperial' ? m / M_PER_FT : m;
}

/** Convert a display-unit number (m or ft) back to meters. */
export function fromDisplayLength(value: number, units: Units): number {
  return units === 'imperial' ? value * M_PER_FT : value;
}

/**
 * Parse a free-form length string into meters. Returns null if unparseable.
 * Metric accepts: "3.45", "3.45m", "345cm", "3450mm".
 * Imperial accepts: `11' 4"`, `11'4"`, `11'`, `4"`, or a plain number (feet).
 */
export function parseLength(input: string, units: Units): number | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;

  if (units === 'imperial') {
    // feet/inches with marks
    if (s.includes("'") || s.includes('"')) {
      const ftMatch = s.match(/(-?\d+(?:\.\d+)?)\s*'/);
      const inMatch = s.match(/(-?\d+(?:\.\d+)?)\s*"/);
      const ft = ftMatch ? parseFloat(ftMatch[1]) : 0;
      const inch = inMatch ? parseFloat(inMatch[1]) : 0;
      if (!ftMatch && !inMatch) return null;
      return ft * M_PER_FT + inch * M_PER_IN;
    }
    const n = parseFloat(s);
    return isNaN(n) ? null : n * M_PER_FT; // plain number = feet
  }

  // metric
  const m = s.match(/^(-?\d+(?:\.\d+)?)\s*(mm|cm|m)?$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (isNaN(n)) return null;
  switch (m[2]) {
    case 'mm':
      return n / 1000;
    case 'cm':
      return n / 100;
    default:
      return n; // meters
  }
}
