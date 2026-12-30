import { lazy, Suspense, useEffect } from 'react';
import { create } from 'zustand';
import { useProjectStore } from '../state/projectStore';

const ImportFlow = lazy(() => import('./ui/ImportFlow'));

const OPEN = 'floorplan-import-open'; // set while a plan is being checked, so a reload comes back to it

function rememberOpen(open: boolean) {
  try {
    if (open) sessionStorage.setItem(OPEN, '1');
    else sessionStorage.removeItem(OPEN);
  } catch {
    // private window
  }
}

/** Full-screen flow: floor plan picture or PDF -> pages -> detected plan -> corrections -> project. */
export const usePlanImport = create<{ open: boolean; file: File | null; start: (file?: File) => void; close: () => void }>()((set) => ({
  open: false,
  file: null,
  start: (file) => {
    rememberOpen(true);
    set({ open: true, file: file ?? null });
  },
  close: () => {
    rememberOpen(false);
    set({ open: false, file: null });
  },
}));

export function PlanImport() {
  const open = usePlanImport((s) => s.open);
  const ready = useProjectStore((s) => s.bootstrapped);
  useEffect(() => {
    try {
      if (ready && sessionStorage.getItem(OPEN)) usePlanImport.setState({ open: true });
    } catch {
      // private window
    }
  }, [ready]);
  if (!open) return null;
  return (
    <Suspense fallback={<div className="fixed inset-0 z-50 flex items-center justify-center bg-app text-muted">Loading…</div>}>
      <ImportFlow />
    </Suspense>
  );
}
