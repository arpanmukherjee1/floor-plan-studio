import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Theme } from '../types/model';

export interface SettingsStore {
  theme: Theme;
  /** Default 3D quality preference applied to new sessions. */
  setTheme: (t: Theme) => void;
}

/** App-level preferences, persisted to localStorage (not part of a project). */
export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      theme: 'light',
      setTheme: (t) => set({ theme: t }),
    }),
    { name: 'floorplan-app-settings' },
  ),
);
