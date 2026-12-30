import { getRepository } from '../../persistence/repo';
import { saveReview } from '../saved/unfinished';
import { useScanStore } from '../scanStore';
import { scanToPlan } from '../scanToPlan';
import type { RoomScan } from '../types';
import { readScanFile } from './readScanFile';
import { writeScanFile } from './writeScanFile';
import type { UpAxis } from './orientScan';

/** Ways into the review screen: a finished capture, a file, or the last scan kept on this device. */

const LAST_SCAN = 'scan:last'; // asset blob key; survives a closed tab on the phone

const breathe = () => new Promise((r) => setTimeout(r, 30)); // lets the busy message paint

interface ReviewOptions {
  notes?: string[];
  /** The scan comes from the walk saved on this device, which stays, so it can be continued. */
  fromWalk?: boolean;
}

export async function reviewScan(scan: RoomScan, { notes = [], fromWalk = false }: ReviewOptions = {}): Promise<void> {
  const { setBusy, openReview } = useScanStore.getState();
  setBusy('Finding walls, doors and furniture');
  await breathe();
  const draft = scanToPlan(scan);
  const review = { scan, file: await writeScanFile(scan), draft, notes };
  openReview(review);
  // Queued right away, so that creating the plan, which clears it, always comes after. A full disk must not lose the review.
  await saveReview(review, fromWalk).catch((e: unknown) => console.warn('[scan] the review could not be saved', e));
  await getRepository().putAssetBlob(LAST_SCAN, review.file).catch(() => undefined);
}

export async function openScanFile(file: File, up?: UpAxis): Promise<void> {
  const { setBusy, setError } = useScanStore.getState();
  setBusy('Reading the scan');
  await breathe();
  try {
    const { scan, notes } = await readScanFile(file, { up });
    await reviewScan(scan, { notes });
  } catch (e) {
    setError(e instanceof Error ? e.message : 'This file could not be opened.');
  }
}

export const lastScan = (): Promise<Blob | undefined> => getRepository().getAssetBlob(LAST_SCAN).catch(() => undefined);
