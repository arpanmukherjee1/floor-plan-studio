import type { PhotoSet, Shot } from '../capture/photoSet';

/** The photos of a walk as small JPEGs, so that a half-finished walk can be stored and picked up again. */

export interface PhotoState {
  photo: PhotoSet['photo'];
  sheet: PhotoSet['sheet'];
  shots: Shot[];
  images: Blob[]; // one per shot
  /** What has been photographed how closely, see PhotoPicker. */
  best: Map<number, number>;
}

export class PhotoArchive {
  private readonly images: Blob[] = [];
  private running: Promise<void> | null = null;

  constructor(
    private readonly photos: PhotoSet,
    saved?: PhotoState,
  ) {
    if (saved) this.images.push(...saved.images);
  }

  private step(): Promise<void> {
    this.running ??= this.compressNext().finally(() => (this.running = null));
    return this.running;
  }

  /** Compress the photos that are waiting now, one after the other, so the walk does not stutter. */
  async catchUp(): Promise<void> {
    for (let left = this.photos.shots.length - this.images.length; left > 0; left--) await this.step();
  }

  private async compressNext(): Promise<void> {
    const shot = this.photos.shots[this.images.length];
    if (shot) this.images.push(await toJpeg(this.photos.readPhoto(shot), this.photos.photo));
  }

  save(): PhotoState {
    const { photo, sheet, shots, picker } = this.photos;
    const count = this.images.length;
    // photos not compressed yet are left out; what they showed may then be photographed again
    return { photo, sheet, shots: shots.slice(0, count), images: this.images.slice(), best: count === shots.length ? picker.best : new Map() };
  }
}

export async function restorePhotos(photos: PhotoSet, saved: PhotoState): Promise<void> {
  if (!saved.images.length) return;
  photos.setLayout(saved.photo, saved.sheet);
  for (const [i, shot] of saved.shots.entries()) {
    photos.writePhoto(shot, await toPixels(saved.images[i], saved.photo));
    photos.shots.push(shot);
  }
  saved.best.forEach((closeness, cell) => photos.picker.best.set(cell, closeness));
}

function canvasFor({ w, h }: PhotoSet['photo']): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
}

let worker: Worker | null = null;
let jobs = 0;

function toJpeg(px: Uint8Array, { w, h }: PhotoSet['photo']): Promise<Blob> {
  worker ??= new Worker(new URL('./jpegWorker.ts', import.meta.url), { type: 'module' });
  const [target, id] = [worker, jobs++];
  return new Promise((ok, fail) => {
    const done = (e: MessageEvent<{ id: number; blob: Blob | null }>) => {
      if (e.data.id !== id) return;
      target.removeEventListener('message', done);
      if (e.data.blob) ok(e.data.blob);
      else fail(new Error('The photo could not be compressed'));
    };
    target.addEventListener('message', done);
    target.addEventListener('error', () => fail(new Error('The photo could not be compressed')), { once: true });
    target.postMessage({ id, px, w, h }, [px.buffer]);
  });
}

async function toPixels(image: Blob, size: PhotoSet['photo']): Promise<Uint8Array> {
  const [, ctx] = canvasFor(size);
  const bitmap = await createImageBitmap(image);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Uint8Array(ctx.getImageData(0, 0, size.w, size.h).data.buffer);
}
