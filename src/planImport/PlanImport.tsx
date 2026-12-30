import { create } from 'zustand';

/** Full-screen flow: floor plan picture or PDF -> page and scale -> detected plan -> corrections -> project. */
export const usePlanImport = create<{ open: boolean; file: File | null; start: (file?: File) => void; close: () => void }>()((set) => ({
  open: false,
  file: null,
  start: (file) => set({ open: true, file: file ?? null }),
  close: () => set({ open: false, file: null }),
}));

export function PlanImport() {
  return null;
}
