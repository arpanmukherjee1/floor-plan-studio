import type { ScanRecorder } from '../capture/recorder';
import { PhotoArchive } from './photoArchive';
import { saveWalk, type SavedWalk } from './unfinished';

/** Stores the running walk every few seconds. */

const FIRST_MS = 2500;
const EVERY_MS = 6000;
const PHOTO_WAIT_MS = 1000;
const WORTH_SAVING = 2000; // points; less is quicker to scan again

export class WalkSaver {
  private readonly archive: PhotoArchive | null;
  private next = performance.now() + FIRST_MS;
  private running: Promise<void> | null = null;
  private failed = false;

  constructor(
    private readonly recorder: ScanRecorder,
    private readonly source: 'phone' | 'demo',
    earlier?: SavedWalk,
  ) {
    this.archive = recorder.photos && new PhotoArchive(recorder.photos, earlier?.photos ?? undefined);
    document.addEventListener('visibilitychange', this.onHide);
  }

  private readonly onHide = () => {
    if (document.visibilityState === 'hidden') void this.save();
  };

  /** Call often; does a little work each time. */
  tick(): void {
    void this.archive?.catchUp().catch(() => undefined);
    if (performance.now() > this.next) void this.save();
  }

  /** Never rejects: a full disk must not end the walk. */
  save(): Promise<void> {
    this.running ??= this.write().finally(() => (this.running = null));
    return this.running;
  }

  private async write(): Promise<void> {
    const { recorder, source } = this;
    if (recorder.finding || recorder.fusion.pointCount < WORTH_SAVING) return;
    // photos that take longer than this go into the next save
    await Promise.race([this.archive?.catchUp().catch(() => undefined), new Promise((r) => setTimeout(r, PHOTO_WAIT_MS))]);
    const began = performance.now();
    try {
      const walk = { source, recorder: recorder.save(), photos: this.archive?.save() ?? null };
      await saveWalk(walk, { source, mode: recorder.mode, area: recorder.fusion.seen.floor.size * 0.01 });
      this.failed = false;
    } catch (e) {
      if (!this.failed) console.warn('[scan] the walk could not be saved', e);
      this.failed = true;
    }
    // big scans take longer to write, so they are written less often
    this.next = performance.now() + Math.max(EVERY_MS, (performance.now() - began) * 12);
  }

  stop(): void {
    document.removeEventListener('visibilitychange', this.onHide);
  }
}
