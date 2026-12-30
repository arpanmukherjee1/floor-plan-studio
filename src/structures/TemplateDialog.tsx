import { create } from 'zustand';

/** "New building": pick a kind (house, warehouse, football pitch …), set its size, create it. */
export const useTemplateDialog = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({ open: false, setOpen: (open) => set({ open }) }));

export function TemplateDialog() {
  return null;
}
