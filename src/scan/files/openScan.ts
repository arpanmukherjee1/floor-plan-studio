import { getRepository } from '../../persistence/repo';
import { useScanStore } from '../scanStore';
import { scanToPlan } from '../scanToPlan';
import type { RoomScan } from '../types';
import { readScanFile } from './readScanFile';
import { writeScanFile } from './writeScanFile';
import type { UpAxis } from './orientScan';

/** Ways into the review screen: a finished capture, a file, or the last scan kept on this device. */

const LAST_SCAN = 'scan:last'; // asset blob key; survives a closed tab on the phone

const breathe = () => new Promise((r) => setTimeout(r, 30)); // lets the busy message paint

export async function reviewScan(scan: RoomScan, notes: string[] = [], file?: Blob): Promise<void> {
  const { setBusy, openReview } = useScanStore.getState();
  setBusy('Finding walls, doors and furniture');
  await breathe();
  const draft = scanToPlan(scan);
  const blob = file ?? (await writeScanFile(scan));
  openReview({ scan, file: blob, draft, notes });
  await getRepository().putAssetBlob(LAST_SCAN, blob).catch(() => undefined); // a full disk must not lose the review
}

export async function openScanFile(file: File, up?: UpAxis): Promise<void> {
  const { setBusy, setError } = useScanStore.getState();
  setBusy('Reading the scan');
  await breathe();
  try {
    const { scan, notes } = await readScanFile(file, { up });
    await reviewScan(scan, notes);
  } catch (e) {
    setError(e instanceof Error ? e.message : 'This file could not be opened.');
  }
}

export const lastScan = (): Promise<Blob | undefined> => getRepository().getAssetBlob(LAST_SCAN).catch(() => undefined);
