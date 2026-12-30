import type { ScanRecorder } from '../capture/recorder';
import { restorePhotos } from './photoArchive';
import type { SavedWalk } from './unfinished';

/** Put a saved walk into a new recorder. `moved`: a new session, whose axes first have to be matched to the old ones. */
export async function restoreWalk(recorder: ScanRecorder, walk: SavedWalk, options: { moved: boolean }): Promise<void> {
  if (recorder.photos && walk.photos)
    await restorePhotos(recorder.photos, walk.photos).catch((e: unknown) => console.warn('[scan] saved photos left out', e));
  recorder.restore(walk.recorder, options);
}
