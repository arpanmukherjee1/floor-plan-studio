import type { MapKind } from './textureLibrary';

/** Trapezoidal metal sheet, one metre wide: colour (greyscale), relief and gloss maps as image URLs. Ribs run along V. */

const RIBS = 5;
const W = 1024;
const H = 64;
const DEPTH = 0.035; // m

/** Height across one rib, 0..1: a broad flat pan, then a narrow raised rib with sloping sides. */
function height(u: number): number {
  const t = (((u * RIBS) % 1) + 1) % 1;
  const ramp = (a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  const stiffener = 0.09 * Math.exp(-(((t - 0.27) / 0.02) ** 2));
  return ramp(0.55, 0.66) - ramp(0.86, 0.97) + stiffener;
}

const made = new Map<MapKind, string>();

export function ribbedSheet(kind: MapKind): string {
  const hit = made.get(kind);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const data = ctx.createImageData(W, H);
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W;
    const e = 1 / W;
    const slope = ((height(u + e) - height(u - e)) * DEPTH) / (2 * e);
    const l = Math.hypot(slope, 1);
    // the pan beside a rib sees less sky
    const shade = 226 - 34 * Math.max(0, height(u - 0.012) + height(u + 0.012) - 2 * height(u)) - 10 * (1 - height(u));
    const rgb =
      kind === 'nor' ? [127.5 - (127.5 * slope) / l, 127.5, 127.5 + 127.5 / l] : kind === 'diff' ? [shade, shade, shade] : [165, 165, 165];
    for (let y = 0; y < H; y++) data.data.set([...rgb, 255], (y * W + x) * 4);
  }
  ctx.putImageData(data, 0, 0);
  const url = canvas.toDataURL('image/png');
  made.set(kind, url);
  return url;
}
