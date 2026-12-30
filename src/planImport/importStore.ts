import { create } from 'zustand';
import type { DraftEditing } from '../scan/review/editing';
import { editOf, scaleSheet, type Sheet, type SheetEdit } from './sheet';
import type { PlanScale } from './types';

/** State of the import screens. Nothing here belongs to the project until "Create". */

export type ImportStage = 'choose' | 'pages' | 'check';

interface ImportStore {
  stage: ImportStage;
  file: File | null;
  /** Pages of the PDF, 0 for a picture. */
  pageCount: number;
  sheets: Sheet[];
  /** Index of the sheet on screen. */
  current: number;
  busy: string | null;
  error: string | null;
  reset: () => void;
  /** Change the sheet on screen. `step: false` while dragging, so a drag is one undo step. */
  change: (edit: (s: SheetEdit) => SheetEdit, options?: { step?: boolean }) => void;
  markStep: () => void;
  undo: () => void;
}

const EMPTY = { stage: 'choose' as const, file: null, pageCount: 0, sheets: [], current: 0, busy: null, error: null };

export const useImport = create<ImportStore>()((set) => {
  const onSheet = (f: (s: Sheet) => Sheet) => set((s) => ({ sheets: s.sheets.map((x, i) => (i === s.current ? f(x) : x)) }));
  return {
    ...EMPTY,
    reset: () => set(EMPTY),
    change: (edit, { step = true } = {}) =>
      onSheet((s) => {
        const before = editOf(s);
        const next = edit(before);
        if (next === before) return s;
        return { ...s, ...next, history: step ? [...s.history, before] : s.history };
      }),
    markStep: () => onSheet((s) => ({ ...s, history: [...s.history, editOf(s)] })),
    undo: () =>
      onSheet((s) => {
        const last = s.history.at(-1);
        return last ? { ...s, ...last, history: s.history.slice(0, -1) } : s;
      }),
  };
});

/** For the review components shared with the scans. */
export const importEditing: DraftEditing = {
  edit: (change, options) =>
    useImport.getState().change((s) => {
      const draft = change(s.draft);
      return draft === s.draft ? s : { ...s, draft };
    }, options),
  markStep: () => useImport.getState().markStep(),
};

export const TYPED: Pick<PlanScale, 'source' | 'reason' | 'trusted'> = { source: 'typed', trusted: true, reason: 'From the length you entered' };

export const setScale = (factor: number): void => useImport.getState().change((s) => scaleSheet(s, factor, TYPED));
