import type { PageContent } from './pdf/pageLines';
import type { Raster } from './types';

/** What kind of file was chosen, and what to say when it cannot be used. */

/** `message` is written for the person. */
export class ImportError extends Error {}

export interface ReadablePdf {
  pages: number;
  /** Data URL. */
  thumbnail(page: number, side: number): Promise<string>;
  content(page: number): Promise<PageContent>;
  /** `scale`: pixels per 1/72 inch. */
  picture(page: number, scale: number): Promise<Raster>;
  close(): void;
}

export const ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp';
const MOST_BYTES = 80e6;

export async function fileKind(file: File): Promise<'pdf' | 'picture'> {
  if (file.size > MOST_BYTES) throw new ImportError('This file is over 80 MB. Export the plan alone, or at a lower resolution.');
  if (!file.size) throw new ImportError('This file is empty.');
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const text = String.fromCharCode(...head);
  if (text.includes('%PDF-')) return 'pdf';
  const is = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  if (is(0x89, 0x50, 0x4e, 0x47) || is(0xff, 0xd8, 0xff) || (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP')) return 'picture';
  if (/\.(dwg|dxf|rvt|skp|ifc)$/i.test(file.name)) throw new ImportError('CAD files cannot be read directly. Export the plan as a PDF from your CAD program; its lines are then read exactly.');
  if (/\.(heic|heif)$/i.test(file.name) || /ftyp(heic|heix|mif1)/.test(text.slice(4, 16))) throw new ImportError('HEIC photos cannot be read here. Take the photo with the button below, or save it as a JPEG first.');
  throw new ImportError('This kind of file cannot be read. Choose a PDF, PNG, JPEG or WebP.');
}
