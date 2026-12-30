/** Draws the grey weave of a texture set off the main thread: a house has a dozen, each a tenth of a second or more. */
import { greyDetail } from './greyDetail';

export interface DetailJob {
  id: number;
  url: string;
  maxSize: number;
  mean: number;
  contrast: number;
}
export interface DetailReply {
  id: number;
  /** Null: this browser cannot do it here. */
  image: ImageData | null;
}
const scope = self as unknown as { onmessage: (e: MessageEvent<DetailJob>) => void; postMessage: (reply: DetailReply, transfer?: Transferable[]) => void };

scope.onmessage = async ({ data: { id, url, maxSize, mean, contrast } }) => {
  try {
    const picture = await createImageBitmap(await (await fetch(url)).blob());
    const size = Math.min(maxSize, picture.width);
    const ctx = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(picture, 0, 0, size, size);
    picture.close();
    const image = ctx.getImageData(0, 0, size, size);
    greyDetail(image.data, mean, contrast);
    scope.postMessage({ id, image }, [image.data.buffer]);
  } catch {
    scope.postMessage({ id, image: null });
  }
};
