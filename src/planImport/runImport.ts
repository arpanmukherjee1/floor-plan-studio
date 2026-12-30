import { analyseInWorker } from './analyseInWorker';
import { fileKind, ImportError, type ReadablePdf } from './files';
import { useImport } from './importStore';
import { decodePicture, toBlob, toGrey } from './pixels';
import { PICTURE_SIDE, readPdfPage, readPicture } from './readSheet';
import { clearSaved } from './saved';
import type { Sheet } from './sheet';

/** The steps behind the import screens: open a file, read pages, turn them. */

let pdf: { file: File; doc: ReadablePdf } | null = null;
let job: AbortController | null = null;

export function stopImport(): void {
  job?.abort();
  job = null;
}

export function closeFile(): void {
  stopImport();
  pdf?.doc.close();
  pdf = null;
}

/** Runs one task at a time; a newer one, or leaving, stops it. */
export async function runTask(label: string, task: (signal: AbortSignal) => Promise<void>): Promise<void> {
  stopImport();
  const mine = (job = new AbortController());
  useImport.setState({ busy: label, error: null });
  try {
    await task(mine.signal);
  } catch (e) {
    if (mine.signal.aborted) return;
    if (!(e instanceof ImportError)) console.error('[plan import]', e);
    useImport.setState({ error: e instanceof ImportError ? e.message : 'This drawing could not be read. Try a sharper picture, or the PDF it came from.' });
  } finally {
    if (job === mine) {
      job = null;
      useImport.setState({ busy: null });
    }
  }
}

async function openedPdf(file: File): Promise<ReadablePdf> {
  if (pdf?.file === file) return pdf.doc;
  pdf?.doc.close();
  pdf = null;
  const { openPdf } = await import('./pdf/openPdf');
  pdf = { file, doc: await openPdf(file) };
  return pdf.doc;
}

export const chooseFile = (file: File): Promise<void> =>
  runTask('Opening the file', async (signal) => {
    const kind = await fileKind(file);
    if (kind === 'pdf') {
      const doc = await openedPdf(file);
      signal.throwIfAborted();
      if (doc.pages > 1) return useImport.setState({ file, pageCount: doc.pages, stage: 'pages', sheets: [], current: 0 });
    }
    useImport.setState({ busy: 'Reading the plan' });
    const sheet = await readOne(file, kind === 'pdf' ? 1 : null, 0, signal);
    signal.throwIfAborted();
    show(file, kind === 'pdf' ? 1 : 0, [sheet]);
  });

export const readPages = (pages: number[]): Promise<void> =>
  runTask('Reading the plan', async (signal) => {
    const { file, pageCount } = useImport.getState();
    if (!file) return;
    const sheets: Sheet[] = [];
    for (const [i, page] of pages.entries()) {
      if (pages.length > 1) useImport.setState({ busy: `Reading page ${i + 1} of ${pages.length}` });
      sheets.push(await readOne(file, page, 0, signal));
      signal.throwIfAborted();
    }
    show(file, pageCount, sheets);
  });

function show(file: File, pageCount: number, sheets: Sheet[]): void {
  void clearSaved(); // a new file replaces the unfinished one
  useImport.setState({ file, pageCount, sheets, current: 0, stage: 'check' });
}

/** Read the sheet on screen again, a quarter turn further clockwise. */
export const turnSheet = (): Promise<void> =>
  runTask('Turning the page', async (signal) => {
    const { file, sheets, current } = useImport.getState();
    const old = sheets[current];
    if (!file || !old) return;
    const next = await readOne(file, old.page, (old.quarters + 1) % 4, signal);
    signal.throwIfAborted();
    useImport.setState({ sheets: sheets.map((s) => (s === old ? { ...next, id: old.id } : s)) });
  });

export async function thumbnail(page: number): Promise<string> {
  const { file } = useImport.getState();
  return (await openedPdf(file!)).thumbnail(page, 360);
}

async function readOne(file: File, page: number | null, quarters: number, signal: AbortSignal): Promise<Sheet> {
  const tools = { toBlob, analyse: (input: Parameters<typeof analyseInWorker>[0]) => analyseInWorker(input, signal) };
  if (page !== null) return readPdfPage(await openedPdf(file), page, quarters, tools);
  let canvas: HTMLCanvasElement;
  try {
    canvas = await decodePicture(file, PICTURE_SIDE);
  } catch {
    throw new ImportError('This picture could not be opened. It may be damaged: save it again as PNG or JPEG.');
  }
  if (Math.max(canvas.width, canvas.height) < 300) throw new ImportError('This picture is too small to read. Use one that is at least 1000 pixels wide.');
  return readPicture(toGrey(canvas), quarters, tools);
}
