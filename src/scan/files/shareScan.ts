import { downloadBlob, slug } from '../../export/fileio';

/**
 * Gets a scan off the phone. Browsers only share a few file types and GLB is not one of them, so the share
 * sheet receives the same bytes named .txt; the importer looks at content, not at the name.
 */

const fileName = (name: string) => `${slug(name)}-${new Date().toISOString().slice(0, 10)}.fpscan`;

const shareable = (name: string, blob: Blob) => new File([blob], `${fileName(name)}.txt`, { type: 'text/plain' });

export function canShareScan(name: string, blob: Blob): boolean {
  return !!navigator.canShare?.({ files: [shareable(name, blob)] });
}

export async function shareScan(name: string, blob: Blob): Promise<void> {
  try {
    await navigator.share({ title: name, files: [shareable(name, blob)] });
  } catch (e) {
    if (!(e instanceof Error && e.name === 'AbortError')) saveScan(name, blob); // closing the sheet is not a failure
  }
}

export function saveScan(name: string, blob: Blob): void {
  downloadBlob(fileName(name), blob);
}
