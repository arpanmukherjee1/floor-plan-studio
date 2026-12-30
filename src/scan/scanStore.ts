import { create } from 'zustand';
import type { CaptureMode, PlanDraft, RoomScan } from './types';

/** State of the scan screens. Nothing here belongs to the project until "Create plan". */

export interface ScanReview {
  scan: RoomScan;
  /** The scan as a GLB: shown in 3D, saved on request, stored with the plan. */
  file: Blob;
  draft: PlanDraft;
  notes: string[];
}

export type ScanStage =
  | { name: 'home' }
  | { name: 'capture'; mode: CaptureMode; source: 'phone' | 'demo'; /** Go on with the saved walk. */ resume?: boolean }
  | { name: 'review' };

interface ScanStore {
  stage: ScanStage;
  review: ScanReview | null;
  /** Earlier drafts, newest last. */
  history: PlanDraft[];
  busy: string | null;
  error: string | null;

  goTo: (stage: ScanStage) => void;
  setBusy: (label: string | null) => void;
  setError: (message: string | null) => void;
  openReview: (review: ScanReview, history?: PlanDraft[]) => void;
  /** The plan was made from it, or it was thrown away. */
  closeReview: () => void;
  /** Change the draft. `step: false` while dragging, so a drag is one undo step. */
  edit: (change: (d: PlanDraft) => PlanDraft, options?: { step?: boolean }) => void;
  /** Remember the current draft as the state undo returns to. */
  markStep: () => void;
  undo: () => void;
}

export const useScanStore = create<ScanStore>()((set) => ({
  stage: { name: 'home' },
  review: null,
  history: [],
  busy: null,
  error: null,

  goTo: (stage) => set({ stage, error: null, busy: null }),
  setBusy: (busy) => set({ busy }),
  setError: (error) => set({ error, busy: null }),
  closeReview: () => set({ review: null, history: [], stage: { name: 'home' }, busy: null, error: null }),
  openReview: (review, history = []) => set({ review, history, stage: { name: 'review' }, busy: null, error: null }),
  edit: (change, { step = true } = {}) =>
    set((s) => {
      if (!s.review) return s;
      const draft = change(s.review.draft);
      if (draft === s.review.draft) return s;
      return { review: { ...s.review, draft }, history: step ? [...s.history, s.review.draft] : s.history };
    }),
  markStep: () => set((s) => (s.review ? { history: [...s.history, s.review.draft] } : s)),
  undo: () =>
    set((s) => {
      const draft = s.history[s.history.length - 1];
      return s.review && draft ? { review: { ...s.review, draft }, history: s.history.slice(0, -1) } : s;
    }),
}));
