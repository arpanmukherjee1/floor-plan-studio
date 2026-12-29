import { create } from 'zustand';
import type { Id } from '../../types/model';
import type { CageMode } from '../geometry/cageOps';

/**
 * What the Object Studio is showing and which tool is active. The object itself lives in the project
 * document (see objectActions.ts), so undo, autosave and placed copies follow every edit.
 */

export type Gizmo = 'select' | 'translate' | 'rotate' | 'scale';
/** parts = whole parts · cage = vertices/edges/faces of one part · profile = its outline */
export type EditScope = 'parts' | 'cage' | 'profile';

export interface StudioState {
  objectId: Id | null; // null = library
  selected: Id[]; // part ids
  gizmo: Gizmo;
  snap: boolean;
  snapStep: number; // m
  showGrid: boolean;
  scope: EditScope;
  cageMode: CageMode;
  cageSelection: ReadonlySet<string>;
  /** Bumped to ask the viewport to frame the object. */
  frameRequest: number;

  set: (patch: Partial<Omit<StudioState, 'set'>>) => void;
  open: (id: Id | null) => void;
  select: (ids: Id[], additive?: boolean) => void;
  setScope: (scope: EditScope) => void;
  setCageMode: (mode: CageMode) => void;
  frame: () => void;
}

const NONE: ReadonlySet<string> = new Set();

export const useStudioStore = create<StudioState>()((set) => ({
  objectId: null,
  selected: [],
  gizmo: 'select',
  snap: true,
  snapStep: 0.01,
  showGrid: true,
  scope: 'parts',
  cageMode: 'face',
  cageSelection: NONE,
  frameRequest: 0,

  set: (patch) => set(patch),
  open: (objectId) => set((s) => ({ objectId, selected: [], scope: 'parts', cageSelection: NONE, frameRequest: s.frameRequest + 1 })),
  select: (ids, additive = false) =>
    set((s) => {
      const toggled = ids.length === 1 && s.selected.includes(ids[0]) ? s.selected.filter((x) => x !== ids[0]) : [...new Set([...s.selected, ...ids])];
      return { selected: additive ? toggled : ids, scope: 'parts', cageSelection: NONE };
    }),
  setScope: (scope) => set((s) => ({ scope, cageSelection: NONE, gizmo: scope === 'cage' && s.gizmo === 'select' ? 'translate' : s.gizmo })),
  setCageMode: (cageMode) => set({ cageMode, cageSelection: NONE }),
  frame: () => set((s) => ({ frameRequest: s.frameRequest + 1 })),
}));
