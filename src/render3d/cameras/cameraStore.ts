/** Field of view and saved viewpoints. Kept in localStorage per project: views are personal, not part of the plan. */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { newId } from '../../lib/id';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { CameraMode, Id } from '../../types/model';
import { cameraBridge, type V3 } from './cameraBridge';

export interface Viewpoint {
  id: Id;
  name: string;
  position: V3;
  target: V3;
  fov: number;
  mode: CameraMode;
  floorId: Id | null;
}

interface CameraStore {
  fov: number;
  /** project id -> views */
  views: Record<Id, Viewpoint[]>;
  setFov: (fov: number) => void;
  setViews: (projectId: Id, views: Viewpoint[]) => void;
}

export const FOV_RANGE = { min: 25, max: 95 };
export const NO_VIEWS: Viewpoint[] = [];

export const useCameraStore = create<CameraStore>()(
  persist(
    (set) => ({
      fov: 60,
      views: {},
      setFov: (fov) => set({ fov }),
      setViews: (projectId, views) => set((s) => ({ views: { ...s.views, [projectId]: views } })),
    }),
    { name: 'floorplan-cameras' },
  ),
);

const projectId = () => useProjectStore.getState().meta.id;
const current = () => useCameraStore.getState().views[projectId()] ?? NO_VIEWS;

export function saveViewpoint(): void {
  const at = cameraBridge.get?.();
  if (!at) return;
  const { threeD, activeFloorId } = useViewStore.getState();
  const n = current().reduce((m, v) => Math.max(m, Number(/^View (\d+)$/.exec(v.name)?.[1] ?? 0)), 0) + 1;
  const view: Viewpoint = { id: newId(), name: `View ${n}`, ...at, fov: useCameraStore.getState().fov, mode: threeD.cameraMode, floorId: activeFloorId };
  useCameraStore.getState().setViews(projectId(), [...current(), view]);
}

export function removeViewpoint(id: Id): void {
  useCameraStore.getState().setViews(projectId(), current().filter((v) => v.id !== id));
}

export function renameViewpoint(id: Id, name: string): void {
  useCameraStore.getState().setViews(projectId(), current().map((v) => (v.id === id ? { ...v, name } : v)));
}

export function goToViewpoint(v: Viewpoint): void {
  const view = useViewStore.getState();
  if (v.floorId && useProjectStore.getState().doc.building.floors.some((f) => f.id === v.floorId)) view.setActiveFloor(v.floorId);
  view.setCameraMode(v.mode);
  useCameraStore.getState().setFov(v.fov);
  // the controls of the new mode mount first and pick their own start
  requestAnimationFrame(() => requestAnimationFrame(() => cameraBridge.set?.(v.position, v.target)));
}
