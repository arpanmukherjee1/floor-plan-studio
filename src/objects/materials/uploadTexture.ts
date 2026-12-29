import { newId } from '../../lib/id';
import { getRepository } from '../../persistence/repo';
import type { TextureRef } from '../../types/model';
import { isNormalMap, isSeamless, reliefFrom, type Pixels } from './pictures';

const MAX_SIDE = 2048;
const RELIEF_SIDE = 1024;

/** Store the user's image in IndexedDB as a texture. Large photos are scaled down first. */
export async function uploadPhoto(file: File): Promise<{ ref: TextureRef; seamless: boolean }> {
  const image = await decode(file);
  const k = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const blob = k < 1 ? await encode(draw(image, MAX_SIDE), file.type) : file;
  const seamless = isSeamless(pixels(draw(image, 256)));
  image.close();
  return { ref: await store(blob), seamless };
}

/** Relief slot: a normal map is kept, any other picture becomes one (light = high). */
export async function uploadRelief(file: Blob): Promise<TextureRef> {
  const image = await decode(file);
  const canvas = draw(image, RELIEF_SIDE);
  image.close();
  const p = pixels(canvas);
  if (isNormalMap(p)) return store(file);
  const relief = reliefFrom(p);
  canvas.getContext('2d')!.putImageData(new ImageData(relief.data as Uint8ClampedArray<ArrayBuffer>, relief.width, relief.height), 0, 0);
  return store(await encode(canvas, 'image/png'));
}

/** Relief from a picture that was uploaded before. */
export async function reliefFromUpload(ref: TextureRef): Promise<TextureRef> {
  const blob = ref.kind === 'uploaded' ? await getRepository().getAssetBlob(ref.assetId) : await (await fetch(ref.url)).blob();
  if (!blob) throw new Error('This image could not be read');
  return uploadRelief(blob);
}

async function decode(file: Blob): Promise<ImageBitmap> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use a PNG, JPG or WebP image');
  try {
    return await createImageBitmap(file);
  } catch {
    throw new Error('This image could not be read');
  }
}

function draw(image: ImageBitmap, maxSide: number): OffscreenCanvas {
  const k = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const pixels = (c: OffscreenCanvas): Pixels => c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
const encode = (c: OffscreenCanvas, type: string) => c.convertToBlob({ type, quality: 0.92 });

async function store(blob: Blob): Promise<TextureRef> {
  const assetId = newId();
  await getRepository().putAssetBlob(assetId, blob);
  return { kind: 'uploaded', assetId };
}
