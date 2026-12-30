import type { Primitive, Raster } from '../types';

/** Draws the line work of a PDF, without its text, into a grey picture. */
export function drawPrimitives(prims: Primitive[], width: number, height: number): Raster {
  const page: Raster = { width, height, data: new Uint8Array(width * height).fill(255) };
  for (const p of prims) {
    if (p.kind === 'fill') fill(page, p.rings, p.grey);
    else if (!p.dashed) stroke(page, p.points, p.closed, Math.max(1.3, p.width), p.grey);
  }
  return page;
}

function stroke(page: Raster, pts: number[], closed: boolean, width: number, grey: number): void {
  const n = pts.length / 2;
  const half = width / 2;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    const [x0, y0, x1, y1] = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
    const l = Math.hypot(x1 - x0, y1 - y0);
    if (l < 1e-6) continue;
    const [ux, uy] = [((x1 - x0) / l) * half, ((y1 - y0) / l) * half];
    // lines of a corner meet when each runs on by half its width
    const e = closed || n > 2 ? 1 : 0;
    fill(page, [[x0 - uy - ux * e, y0 + ux - uy * e, x1 - uy + ux * e, y1 + ux + uy * e, x1 + uy + ux * e, y1 - ux + uy * e, x0 + uy - ux * e, y0 - ux - uy * e]], grey);
  }
}

/** Even-odd fill. Light areas keep to whole pixels, so a hairline left around them stays visible. */
export function fill({ width, height, data }: Raster, rings: number[][], grey: number): void {
  let top = Infinity;
  let bottom = -Infinity;
  for (const r of rings)
    for (let i = 1; i < r.length; i += 2) {
      top = Math.min(top, r[i]);
      bottom = Math.max(bottom, r[i]);
    }
  const inset = grey > 200 ? 0.5 : 0;
  const xs: number[] = [];
  for (let y = Math.max(0, Math.ceil(top - 0.5 + inset)); y <= Math.min(height - 1, Math.floor(bottom - 0.5 - inset)); y++) {
    xs.length = 0;
    const at = y + 0.5;
    for (const r of rings)
      for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length;
        const [y0, y1] = [r[i + 1], r[j + 1]];
        if (y0 <= at === y1 <= at) continue;
        xs.push(r[i] + ((at - y0) / (y1 - y0)) * (r[j] - r[i]));
      }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k] - 0.5 + inset));
      const to = Math.min(width, Math.floor(xs[k + 1] - 0.5 - inset) + 1);
      if (to > from) data.fill(grey, y * width + from, y * width + to);
    }
  }
}
