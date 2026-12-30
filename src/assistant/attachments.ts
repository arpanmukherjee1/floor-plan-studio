import type { Attachment } from './assistantStore';

const MAX_SIDE = 2000; // px; larger pictures cost more and are scaled down by Claude anyway
const MAX_PDF = 20 * 1024 * 1024;

export const ACCEPT = 'image/png,image/jpeg,image/webp,application/pdf';

/** Makes a file ready to send, or says in a sentence why it can't be. */
export async function toAttachment(file: File): Promise<Attachment> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_PDF) throw new Error('This PDF is larger than 20 MB. Send only the pages that matter.');
    return { name: file.name, blob: file };
  }
  if (!ACCEPT.includes(file.type) || !file.type) throw new Error('Attach a picture (PNG, JPEG, WebP) or a PDF.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This picture could not be opened.');
  });
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k))];
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff'; // a transparent drawing would turn black in JPEG
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  if (!blob) throw new Error('This picture could not be opened.');
  return { name: file.name, blob };
}
