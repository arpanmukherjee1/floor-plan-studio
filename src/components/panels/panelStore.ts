import { create } from 'zustand';

/** Which side-panel tab is open. On phones the panel is a sheet, hidden until a tab is tapped. */
export type PanelTab = 'properties' | 'catalog' | 'materials' | 'styles' | 'site' | 'services';

export interface PanelStore {
  tab: PanelTab;
  /** Tab to return to when the selection is cleared. */
  previous: PanelTab;
  sheetOpen: boolean;
  /** Item part chosen in the Materials tab. */
  materialSlot: string | null;
  openTab: (t: PanelTab) => void;
  closeSheet: () => void;
  setMaterialSlot: (key: string | null) => void;
}

export const usePanelStore = create<PanelStore>()((set) => ({
  tab: 'catalog',
  previous: 'catalog',
  sheetOpen: false,
  materialSlot: null,
  openTab: (tab) => set((s) => ({ tab, sheetOpen: true, previous: tab === 'properties' ? s.previous : tab })),
  closeSheet: () => set({ sheetOpen: false }),
  setMaterialSlot: (materialSlot) => set({ materialSlot }),
}));
