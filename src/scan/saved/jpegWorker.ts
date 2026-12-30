/** Compresses photos off the main thread: browsers only do it there when the page is idle, which a scan never is. */
interface Job {
  id: number;
  px: Uint8Array<ArrayBuffer>;
  w: number;
  h: number;
}
const scope = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage: (reply: { id: number; blob: Blob | null }) => void };

scope.onmessage = async ({ data: { id, px, w, h } }) => {
  try {
    const canvas = new OffscreenCanvas(w, h);
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0);
    scope.postMessage({ id, blob: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 }) });
  } catch {
    scope.postMessage({ id, blob: null });
  }
};
