import { GRID_H, GRID_W, type DepthFusion } from './depthFusion';
import { invertRigid, multiply, type Mat4 } from './matrix';

/**
 * Photos taken during the walk, packed side by side into a few large sheets.
 * Two sources fill it: the phone camera (cameraPhotos.ts) and the demo walk (testing/demoWalk.ts).
 */

export interface Shot {
  pose: Float32Array;
  viewProjection: Float32Array;
  /** Depth grid of the same moment; tells whether a point was visible in this photo. */
  depth: Float32Array;
  /** Position in the sheet, px. */
  x: number;
  y: number;
  page: number;
  /** Brightness correction against the other photos. */
  gain: number;
}

export interface PhotoSet {
  shots: Shot[];
  photo: { w: number; h: number };
  sheet: { w: number; h: number };
  pageCount: number;
  /** Quarter-size RGBA copies of every sheet; row 0 is v = 0. */
  readThumbs: () => Uint8Array[];
  readonly picker: PhotoPicker;
  /** RGBA pixels of one photo, for saving and restoring a walk. `writePhoto` adds the sheet if needed. */
  readPhoto: (shot: Shot) => Uint8Array;
  writePhoto: (shot: Shot, px: Uint8Array) => void;
  /** Take over the layout of a saved set, before its photos are written. */
  setLayout: (photo: PhotoSet['photo'], sheet: PhotoSet['sheet']) => void;
  /** One sheet as JPEG with each photo's gain applied. */
  encodePage: (page: number) => Promise<Blob>;
}

export const MAX_PAGES = 3;
export const makeShot = (pose: Mat4, projection: Mat4, depth: Float32Array, slot: { x: number; y: number; page: number }): Shot => ({
  pose: Float32Array.from(pose),
  viewProjection: multiply(projection, invertRigid(pose)),
  depth: depth.slice(),
  ...slot,
  gain: 1,
});

/** Decides when the current view deserves a photo: steady, and showing something new or clearly closer. */
export class PhotoPicker {
  private before: Float32Array | null = null;
  readonly best = new Map<number, number>(); // 25 cm cell -> best closeness so far

  /** Returns a function that records the view as photographed, or null when it is not worth it. */
  consider(fusion: DepthFusion, pose: Mat4, seconds: number): (() => void) | null {
    const M = pose;
    const was = this.before;
    this.before = Float32Array.from(M);
    if (!was) return null;
    const turned = Math.acos(Math.min(1, M[8] * was[8] + M[9] * was[9] + M[10] * was[10]));
    const moved = Math.hypot(M[12] - was[12], M[13] - was[13], M[14] - was[14]);
    if (turned / seconds > 0.6 || moved / seconds > 0.8) return null; // would blur

    let total = 0;
    let better = 0;
    const views: [number, number][] = [];
    const at = (v: number) => Math.floor(v * 4) + 1024;
    for (let i = 0; i < GRID_W * GRID_H; i += 5) {
      if (!fusion.solid[i]) continue;
      total++;
      const key = (at(fusion.world[i * 3]) * 2048 + at(fusion.world[i * 3 + 1])) * 2048 + at(fusion.world[i * 3 + 2]);
      const closeness = 1 / Math.max(0.8, fusion.depth[i]);
      if (closeness > 1.4 * (this.best.get(key) ?? 0)) better++;
      views.push([key, closeness]);
    }
    if (total < 150 || better < total * 0.16) return null;
    return () => {
      for (const [key, q] of views) if (q > (this.best.get(key) ?? 0)) this.best.set(key, q);
    };
  }
}

/** Apply gains to raw sheet pixels and compress. Browser only. */
export async function encodeSheet(px: Uint8Array, set: Pick<PhotoSet, 'shots' | 'photo' | 'sheet'>, page: number): Promise<Blob> {
  const { photo, sheet, shots } = set;
  for (const s of shots) {
    if (s.page !== page) continue;
    for (let y = s.y; y < s.y + photo.h; y++)
      for (let q = (y * sheet.w + s.x) * 4, end = q + photo.w * 4; q < end; q += 4)
        for (let c = 0; c < 3; c++) px[q + c] = Math.min(255, px[q + c] * s.gain);
  }
  for (let q = 3; q < px.length; q += 4) px[q] = 255;
  const canvas = document.createElement('canvas');
  canvas.width = sheet.w;
  canvas.height = sheet.h;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px), sheet.w, sheet.h), 0, 0);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.88));
  if (!blob) throw new Error('The photos could not be compressed');
  return blob;
}
