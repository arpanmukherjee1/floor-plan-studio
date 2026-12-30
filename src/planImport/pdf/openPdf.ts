import { getDocument, GlobalWorkerOptions, OPS, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import jbig2 from 'pdfjs-dist/wasm/jbig2.wasm?url';
import openjpeg from 'pdfjs-dist/wasm/openjpeg.wasm?url';
import qcms from 'pdfjs-dist/wasm/qcms_bg.wasm?url';
import sans from 'pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf?url';
import sansBold from 'pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf?url';
import { ImportError, type ReadablePdf } from '../files';
import { toGrey } from '../pixels';
import type { Raster } from '../types';
import { readPage, type PageContent, type PdfPage } from './pageLines';

/** pdf.js with everything it loads bundled with the app. Reached through import() only. */

GlobalWorkerOptions.workerSrc = workerUrl;

const BUNDLED: Record<string, string> = {
  'jbig2.wasm': jbig2,
  'openjpeg.wasm': openjpeg,
  'qcms_bg.wasm': qcms,
  'LiberationSans-Regular.ttf': sans,
  'LiberationSans-Bold.ttf': sansBold,
};

class BundledFiles {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const url = BUNDLED[filename];
    if (!url) throw new Error(`${filename} is not bundled`); // pdf.js then falls back to the system's fonts
    return new Uint8Array(await (await fetch(url)).arrayBuffer());
  }
}

export async function openPdf(file: Blob): Promise<ReadablePdf> {
  let doc: PDFDocumentProxy;
  try {
    doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()), BinaryDataFactory: BundledFiles, useWorkerFetch: false, verbosity: 0 }).promise;
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new ImportError('This PDF is protected by a password. Open it, save a copy without the password, and choose that one.');
    throw new ImportError('This PDF could not be opened. It may be damaged: export it again, or upload a picture of the page.');
  }
  const layers = await doc.getOptionalContentConfig().catch(() => null);
  const draw = async (page: PDFPageProxy, scale: number) => {
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    await page.render({ canvas, viewport, background: '#ffffff' }).promise;
    return canvas;
  };
  return {
    pages: doc.numPages,
    async thumbnail(n, side) {
      const page = await doc.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const canvas = await draw(page, side / Math.max(width, height));
      return canvas.toDataURL('image/png');
    },
    async content(n): Promise<PageContent> {
      const page = await doc.getPage(n);
      return readPage(page as unknown as PdfPage, OPS as unknown as Record<string, number>, (group) => {
        try {
          return !layers || layers.isVisible(group as never);
        } catch {
          return true;
        }
      });
    },
    async picture(n, scale): Promise<Raster> {
      return toGrey(await draw(await doc.getPage(n), scale));
    },
    close: () => void doc.loadingTask.destroy(),
  };
}
