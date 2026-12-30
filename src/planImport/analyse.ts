import { drawPrimitives } from './detect/draw';
import { findPlan } from './detect/findPlan';
import { findInk } from './detect/ink';
import { findSheet, pageSize, pageToPhoto, sample, skewAngle, turn, turnedSize } from './detect/straighten';
import type { FoundPlan, Primitive, Raster } from './types';

/** From a picture, or the line work of a PDF page, to walls. Runs in worker.ts. */

export interface AnalyseInput {
  /** What the person sees. */
  picture: Raster;
  /** Line work of a vector PDF, in pixels of `picture`; read instead of the picture. */
  prims?: Primitive[];
  /** Pixels per metre, when known. */
  metre?: number;
  /** Clockwise quarter turns the person asked for. */
  quarters?: number;
}

export interface Analysis {
  plan: FoundPlan;
  /** Upright and flat; the plan's coordinates are its pixels. */
  picture: Raster;
  /** Pixels per metre judged from the drawing itself. */
  guess: { metre: number; from: 'doors' | 'walls' };
}

const FLAT_PAGE = 2200;

export function analyse({ picture, prims, metre, quarters = 0 }: AnalyseInput): Analysis {
  if (prims) {
    const lines = quarterTurn(drawPrimitives(withoutHatch(prims), picture.width, picture.height), quarters);
    const upright = quarterTurn(picture, quarters);
    const angle = skewAngle(findInk(lines));
    const found = findPlan(findInk(turn(lines, angle)), metre, angle);
    return { ...found, picture: turn(upright, angle) };
  }
  let page = quarterTurn(picture, quarters);
  const sheet = findSheet(page);
  if (sheet) {
    const size = pageSize(sheet, FLAT_PAGE);
    page = sample(page, size.width, size.height, pageToPhoto(sheet, size.width, size.height));
  }
  const ink = findInk(page);
  const angle = skewAngle(ink);
  if (!angle) return { ...findPlan(ink, metre), picture: page };
  const straight = turn(page, angle, paperTone(page));
  return { ...findPlan(findInk(straight), metre, angle), picture: straight };
}

/** Leaves out the slanted lines that fill walls: many short ones at one angle. Their outlines say more. */
export function withoutHatch(prims: Primitive[]): Primitive[] {
  const angles = new Map<number, Primitive[]>();
  for (const p of prims) {
    if (p.kind !== 'line' || p.points.length !== 4) continue;
    const [x0, y0, x1, y1] = p.points;
    const degrees = Math.round(((Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI + 360) % 180);
    if (Math.min(degrees % 90, 90 - (degrees % 90)) < 12) continue;
    angles.set(degrees, [...(angles.get(degrees) ?? []), p]);
  }
  const hatch = new Set([...angles.values()].filter((list) => list.length > 40).flat());
  return hatch.size ? prims.filter((p) => !hatch.has(p)) : prims;
}

/** Where a point of the page lies after `analyse` has turned it. */
export function follow(p: { x: number; y: number }, size: { width: number; height: number }, quarters: number, angle: number): { x: number; y: number } {
  let { x, y } = p;
  let { width, height } = size;
  for (let i = 0; i < quarters % 4; i++) [x, y, width, height] = [height - y, x, height, width];
  const out = turnedSize(width, height, angle);
  const [dx, dy, c, s] = [x - width / 2, y - height / 2, Math.cos(angle), Math.sin(angle)];
  return { x: dx * c - dy * s + out.width / 2, y: dx * s + dy * c + out.height / 2 };
}

export function quarterTurn(p: Raster, quarters: number): Raster {
  let out = p;
  for (let i = 0; i < quarters % 4; i++) {
    const { width: w, height: h, data } = out;
    const next = new Uint8Array(data.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) next[x * h + (h - 1 - y)] = data[y * w + x];
    out = { width: h, height: w, data: next };
  }
  return out;
}

function paperTone({ data }: Raster): number {
  const counts = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 13) counts[data[i]]++;
  return counts.indexOf(Math.max(...counts));
}

/** Too little to call a plan. */
export const looksEmpty = (plan: FoundPlan): boolean => {
  const total = plan.walls.reduce((s, w) => s + Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y), 0);
  return plan.walls.length < 3 || total < Math.max(plan.width, plan.height) * 0.4;
};
