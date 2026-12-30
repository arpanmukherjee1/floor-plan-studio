import { lazy, Suspense } from 'react';
import { create } from 'zustand';

/** "New building": pick a kind (house, warehouse, football pitch …), set its size, create it. */
export const useTemplateDialog = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({ open: false, setOpen: (open) => set({ open }) }));

const TemplatePicker = lazy(() => import('./TemplatePicker'));

export function TemplateDialog() {
  const open = useTemplateDialog((s) => s.open);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <TemplatePicker onClose={() => useTemplateDialog.getState().setOpen(false)} />
    </Suspense>
  );
}
