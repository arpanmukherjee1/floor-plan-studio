import { ScanRecorder } from '../capture/recorder';
import type { CaptureMode, RoomScan } from '../types';
import { demoFrames, DemoPhotos, seededRandom, walkFrames, type Walk } from './demoWalk';

/** The whole simulated walk without a screen: noisy depth frames -> real fusion -> finished scan. */
export async function recordDemoScan(mode: CaptureMode, { withPhotos = true } = {}): Promise<RoomScan> {
  const photos = withPhotos ? new DemoPhotos() : null;
  const recorder = new ScanRecorder(mode, photos, seededRandom(1));
  for (const frame of demoFrames()) {
    recorder.addFrame(frame);
    photos?.consider(recorder.fusion, frame);
  }
  const scan = await recorder.finish('demo', async () => undefined);
  if (!scan) throw new Error('The demo walk captured nothing');
  return scan;
}

/** The same for any flat, without photos. */
export async function recordWalk(walk: Walk, mode: CaptureMode): Promise<RoomScan> {
  const recorder = new ScanRecorder(mode, null, seededRandom(1));
  for (const frame of walkFrames(walk)) recorder.addFrame(frame);
  const scan = await recorder.finish('demo', async () => undefined);
  if (!scan) throw new Error('The walk captured nothing');
  return scan;
}
