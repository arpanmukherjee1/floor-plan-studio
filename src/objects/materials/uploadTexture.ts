import { newId } from '../../lib/id';
import { getRepository } from '../../persistence/repo';
import type { TextureRef } from '../../types/model';

const MAX_SIDE = 2048;

/** Store the user's image in IndexedDB as a texture. Large photos are scaled down first. */
export async function uploadTexture(file: File): Promise<TextureRef> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use a PNG, JPG or WebP image');
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('This image could not be read');
  }
  const k = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const blob = k < 1 ? await scaled(image, k, file.type) : file;
  image.close();
  const assetId = newId();
  await getRepository().putAssetBlob(assetId, blob);
  return { kind: 'uploaded', assetId };
}

async function scaled(image: ImageBitmap, k: number, type: string): Promise<Blob> {
  const canvas = new OffscreenCanvas(Math.round(image.width * k), Math.round(image.height * k));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type, quality: 0.92 });
}
