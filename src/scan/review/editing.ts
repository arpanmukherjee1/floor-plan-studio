import { createContext, useContext } from 'react';
import { useScanStore } from '../scanStore';
import type { PlanDraft } from '../types';

/** Where the review components send their corrections: the scan store, unless a provider says otherwise (planImport). */
export interface DraftEditing {
  /** Change the draft. `step: false` while dragging, so a drag is one undo step. */
  edit: (change: (d: PlanDraft) => PlanDraft, options?: { step?: boolean }) => void;
  /** Remember the current draft as the state undo returns to. */
  markStep: () => void;
}

export const DraftEditingContext = createContext<DraftEditing>(useScanStore.getState());
export const useDraftEditing = (): DraftEditing => useContext(DraftEditingContext);
