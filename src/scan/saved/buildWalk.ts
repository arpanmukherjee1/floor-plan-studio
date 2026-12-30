import { CameraPhotos } from '../capture/cameraPhotos';
import { createContext } from '../capture/captureSession';
import { ScanRecorder } from '../capture/recorder';
import { reviewScan } from '../files/openScan';
import { useScanStore } from '../scanStore';
import { restoreWalk } from './restoreWalk';
import { loadWalk } from './unfinished';

/** Turn what a walk captured into a scan and open its review. */
export async function buildAndReview(recorder: ScanRecorder, source: 'phone' | 'demo', show: (label: string) => void, wanted = () => true): Promise<void> {
  if (recorder.fusion.pointCount < 500) throw new Error('Nothing was captured. Move slowly, in good light, and point at the walls.');
  const scan = await recorder.finish(source, async (label, fraction) => {
    show(fraction ? `${label} ${Math.round(fraction * 100)}%` : label);
    await new Promise((r) => setTimeout(r, 0));
  });
  if (!scan) throw new Error('Too little was captured to build a surface. Scan again and move closer to the walls.');
  if (!wanted()) return;
  show('Finding walls, doors and furniture');
  await reviewScan(scan, { fromWalk: true });
}

/** The same from the saved walk alone, without going back to the room. */
export async function reviewSavedWalk(): Promise<void> {
  const { setBusy, setError } = useScanStore.getState();
  setBusy('Building the scan');
  let photos: CameraPhotos | null = null;
  try {
    const walk = await loadWalk();
    if (!walk) throw new Error('The saved walk is no longer on this device.');
    photos = walk.photos?.images.length ? new CameraPhotos(createContext(document.createElement('canvas'))) : null;
    const recorder = new ScanRecorder(walk.recorder.mode, photos);
    await restoreWalk(recorder, walk, { moved: false });
    await buildAndReview(recorder, walk.source, setBusy);
  } catch (e) {
    setError(e instanceof Error ? e.message : 'The scan could not be built.');
  } finally {
    photos?.dispose();
  }
}
