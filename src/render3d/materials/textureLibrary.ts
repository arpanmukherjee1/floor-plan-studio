import {
  CanvasTexture,
  LinearSRGBColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  type ColorSpace,
} from 'three';
import { getRepository } from '../../persistence/repo';
import type { TextureRef } from '../../types/model';
import type { DetailJob, DetailReply } from './detailWorker';
import { greyDetail } from './greyDetail';
import { ribbedSheet } from './ribbedSheet';

/**
 * Loads image textures once and hands out shared `Texture`s that fill in when the image arrives.
 * Bundled sets live in public/assets/textures/<set>/{diff,nor,rough}.jpg.
 */

const ANISOTROPY = 8;
const cache = new Map<string, Texture>();
const pending = new Set<Promise<void>>();
const listeners = new Set<() => void>();

/** Called whenever an image lands, so on-demand renderers (path tracer, thumbnails) can refresh. */
export function onTextureLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Resolves once every texture requested so far has loaded or failed. */
export async function texturesReady(): Promise<void> {
  while (pending.size) await Promise.all(pending);
}

export const texturesPending = (): boolean => pending.size > 0;

export function track(p: Promise<unknown>): void {
  const done: Promise<void> = p.then(
    () => undefined,
    (e: unknown) => console.warn('[textures]', e),
  ).then(() => {
    pending.delete(done);
    listeners.forEach((fn) => fn());
  });
  pending.add(done);
}

export const assetUrl = (path: string): string => `${import.meta.env.BASE_URL}assets/${path}`;
/** Sets called `proc.*` are drawn in code instead of loaded. */
const setUrl = (set: string, file: MapKind) => (set.startsWith('proc.') ? ribbedSheet(file) : assetUrl(`textures/${set}/${file}.jpg`));

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

function prepare(t: Texture, colorSpace: ColorSpace): Texture {
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = colorSpace;
  t.anisotropy = ANISOTROPY;
  t.userData.mimeType = 'image/jpeg'; // GLTFExporter would write PNG, about ten times larger
  return t;
}

function fromUrl(key: string, url: () => Promise<string>, colorSpace: ColorSpace): Texture {
  const hit = cache.get(key);
  if (hit) return hit;
  const t = prepare(new Texture(), colorSpace);
  cache.set(key, t);
  track(
    url()
      .then(loadImage)
      .then((img) => {
        t.image = img;
        t.needsUpdate = true;
      }),
  );
  return t;
}

export type MapKind = 'diff' | 'nor' | 'rough';

export function setTexture(set: string, kind: MapKind): Texture {
  return fromUrl(
    `${set}/${kind}`,
    async () => setUrl(set, kind),
    kind === 'diff' ? SRGBColorSpace : LinearSRGBColorSpace,
  );
}

export function refTexture(ref: TextureRef, colorSpace: ColorSpace): Texture {
  if (ref.kind === 'bundled') return fromUrl(`${ref.url}|${colorSpace}`, async () => ref.url, colorSpace);
  return fromUrl(
    `asset:${ref.assetId}|${colorSpace}`,
    async () => {
      const blob = await getRepository().getAssetBlob(ref.assetId);
      if (!blob) throw new Error(`Texture missing: ${ref.assetId}`);
      return URL.createObjectURL(blob);
    },
    colorSpace,
  );
}

const DETAIL_SIZE = 1024;
const DETAIL_MEAN = 225; // sRGB grey the detail averages to, so tint × detail ≈ tint

/**
 * Greyscale version of a set's albedo, normalised so multiplying by a colour gives that colour + weave.
 * `contrast` above 1 deepens the weave.
 */
export function detailTexture(set: string, contrast = 1): Texture {
  const key = `${set}/detail${contrast}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const c0 = canvas.getContext('2d')!;
  c0.fillStyle = `rgb(${DETAIL_MEAN},${DETAIL_MEAN},${DETAIL_MEAN})`;
  c0.fillRect(0, 0, 4, 4);
  const t = prepare(new CanvasTexture(canvas), SRGBColorSpace);
  cache.set(key, t);
  track(
    detailImage(setUrl(set, 'diff'), contrast).then((image) => {
      const out = document.createElement('canvas');
      [out.width, out.height] = [image.width, image.height];
      out.getContext('2d', { willReadFrequently: true })!.putImageData(image, 0, 0);
      t.dispose(); // the GPU copy has the placeholder's size
      t.image = out;
      t.needsUpdate = true;
    }),
  );
  return t;
}

let worker: Worker | null = null;
let jobs = 0;

async function detailImage(url: string, contrast: number): Promise<ImageData> {
  return (await inWorker(url, contrast)) ?? here(url, contrast);
}

function inWorker(url: string, contrast: number): Promise<ImageData | null> {
  if (typeof OffscreenCanvas === 'undefined') return Promise.resolve(null);
  const target = (worker ??= new Worker(new URL('./detailWorker.ts', import.meta.url), { type: 'module' }));
  const job: DetailJob = { id: jobs++, url: new URL(url, location.href).href, maxSize: DETAIL_SIZE, mean: DETAIL_MEAN, contrast };
  return new Promise((ok) => {
    const finish = (image: ImageData | null) => {
      target.removeEventListener('message', done);
      target.removeEventListener('error', failed);
      ok(image);
    };
    const done = (e: MessageEvent<DetailReply>) => e.data.id === job.id && finish(e.data.image);
    const failed = () => finish(null);
    target.addEventListener('message', done);
    target.addEventListener('error', failed);
    target.postMessage(job);
  });
}

async function here(url: string, contrast: number): Promise<ImageData> {
  const img = await loadImage(url);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(DETAIL_SIZE, img.naturalWidth);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  greyDetail(image.data, DETAIL_MEAN, contrast);
  return image;
}
