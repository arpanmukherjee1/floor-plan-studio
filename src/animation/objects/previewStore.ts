import { create } from 'zustand';
import type { Id } from '../../types/model';

/** Trying out an object's movement in the Object Studio. Nothing here is saved. */
interface PreviewStore {
  playing: boolean;
  /** Moment on the timeline that is shown, or null: the object at rest, ready to be edited. */
  time: number | null;
  trackId: Id | null;
  /** Index of the chosen key on that track. */
  key: number | null;
  set: (patch: Partial<Omit<PreviewStore, 'set'>>) => void;
}

export const usePreviewStore = create<PreviewStore>()((set) => ({ playing: false, time: null, trackId: null, key: null, set: (patch) => set(patch) }));

/** Back to rest. */
export const endPreview = (): void => usePreviewStore.setState({ playing: false, time: null });
