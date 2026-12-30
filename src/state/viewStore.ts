import { create } from 'zustand';
import type { CameraMode, EditorMode, Id, Project, Quality, ServiceSystem } from '../types/model';

export interface View2D {
  panX: number; // px offset of world origin from canvas top-left
  panY: number;
  zoom: number; // px per meter
}

export interface View3D {
  cameraMode: CameraMode;
  quality: Quality;
  showAllFloors: boolean;
  showRoof: boolean; // force ceilings/roof on (also always on in first-person)
  /** live = real-time walkthrough · photo = progressive path tracing of the current view */
  render: 'live' | 'photo';
  /** Allow selecting/moving things and changing finishes directly in 3D. */
  editing: boolean;
}

export interface ViewStore {
  mode: EditorMode;
  activeFloorId: Id | null;
  twoD: View2D;
  threeD: View3D;
  notesPanelOpen: boolean;
  helpOpen: boolean;
  /** Building services drawn on the plan and, through the walls, in 3D. */
  visibleSystems: ServiceSystem[];
  /** What the show/hide button brings back. */
  lastSystems: ServiceSystem[];
  showStructure: boolean;

  init: (p: Project) => void;
  setMode: (m: EditorMode) => void;
  setActiveFloor: (id: Id) => void;
  setView2D: (patch: Partial<View2D>) => void;
  /** Show the whole plan; the canvas works out the zoom when it finds the starting view. */
  fitPlan: () => void;
  panBy: (dx: number, dy: number) => void;
  setCameraMode: (m: CameraMode) => void;
  setQuality: (q: Quality) => void;
  toggleShowAllFloors: () => void;
  toggleRoof: () => void;
  setRender: (r: View3D['render']) => void;
  setEditing3D: (on: boolean) => void;
  toggleNotesPanel: () => void;
  toggleHelp: () => void;
  setHelp: (open: boolean) => void;
  setVisibleSystems: (systems: ServiceSystem[]) => void;
  setShowStructure: (on: boolean) => void;
}

export const DEFAULT_ZOOM = 48; // px per meter

export const useViewStore = create<ViewStore>()((set) => ({
  mode: 'design',
  activeFloorId: null,
  twoD: { panX: 0, panY: 0, zoom: DEFAULT_ZOOM },
  threeD: { cameraMode: 'orbit', quality: 'realistic', showAllFloors: false, showRoof: false, render: 'live', editing: true },
  notesPanelOpen: false,
  helpOpen: false,
  visibleSystems: [],
  lastSystems: [],
  showStructure: true,

  init: (p) =>
    set({
      mode: 'design',
      activeFloorId: p.building.floors[0]?.id ?? null,
      twoD: { panX: 0, panY: 0, zoom: DEFAULT_ZOOM },
      threeD: { cameraMode: 'orbit', quality: 'realistic', showAllFloors: false, showRoof: false, render: 'live', editing: true },
      visibleSystems: [],
      lastSystems: [],
    }),
  setMode: (m) => set({ mode: m }),
  setActiveFloor: (id) => set({ activeFloorId: id }),
  setView2D: (patch) => set((s) => ({ twoD: { ...s.twoD, ...patch } })),
  fitPlan: () => set({ twoD: { panX: 0, panY: 0, zoom: DEFAULT_ZOOM } }),
  panBy: (dx, dy) => set((s) => ({ twoD: { ...s.twoD, panX: s.twoD.panX + dx, panY: s.twoD.panY + dy } })),
  setCameraMode: (m) => set((s) => ({ threeD: { ...s.threeD, cameraMode: m } })),
  setQuality: (q) => set((s) => ({ threeD: { ...s.threeD, quality: q } })),
  toggleShowAllFloors: () => set((s) => ({ threeD: { ...s.threeD, showAllFloors: !s.threeD.showAllFloors } })),
  setRender: (render) => set((s) => ({ threeD: { ...s.threeD, render } })),
  setEditing3D: (editing) => set((s) => ({ threeD: { ...s.threeD, editing } })),
  toggleRoof: () => set((s) => ({ threeD: { ...s.threeD, showRoof: !s.threeD.showRoof } })),
  toggleNotesPanel: () => set((s) => ({ notesPanelOpen: !s.notesPanelOpen })),
  toggleHelp: () => set((s) => ({ helpOpen: !s.helpOpen })),
  setHelp: (open) => set({ helpOpen: open }),
  setVisibleSystems: (visibleSystems) => set({ visibleSystems }),
  setShowStructure: (showStructure) => set({ showStructure }),
}));
