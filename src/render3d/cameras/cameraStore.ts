/** Field of view (personal, in localStorage) and the saved viewpoints of the project. */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { newId } from '../../lib/id';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { Id, Viewpoint } from '../../types/model';
import { cameraBridge } from './cameraBridge';

interface CameraStore {
  fov: number;
  setFov: (fov: number) => void;
}

export const FOV_RANGE = { min: 25, max: 95 };
const STORAGE_KEY = 'floorplan-cameras';

export const useCameraStore = create<CameraStore>()(persist((set) => ({ fov: 60, setFov: (fov) => set({ fov }) }), { name: STORAGE_KEY }));

const OLD_VIEWS = readOldViews();

/** Views used to live in localStorage per project; projects saved since then carry their own. */
function readOldViews(): Record<Id, Viewpoint[]> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}').state?.views ?? {};
  } catch {
    return {};
  }
}

export function adoptOldViews(): void {
  const { meta, doc, setViewpoints } = useProjectStore.getState();
  const old = OLD_VIEWS[meta.id];
  delete OLD_VIEWS[meta.id];
  if (old?.length && !doc.viewpoints.length) setViewpoints(old);
}

const current = () => useProjectStore.getState().doc.viewpoints;
const put = (views: Viewpoint[]) => useProjectStore.getState().setViewpoints(views);

export function saveViewpoint(): void {
  const at = cameraBridge.get?.();
  if (!at) return;
  const { threeD, activeFloorId } = useViewStore.getState();
  const n = current().reduce((m, v) => Math.max(m, Number(/^View (\d+)$/.exec(v.name)?.[1] ?? 0)), 0) + 1;
  put([...current(), { id: newId(), name: `View ${n}`, ...at, fov: useCameraStore.getState().fov, mode: threeD.cameraMode, floorId: activeFloorId }]);
}

export const removeViewpoint = (id: Id): void => put(current().filter((v) => v.id !== id));

export const renameViewpoint = (id: Id, name: string): void => put(current().map((v) => (v.id === id ? { ...v, name } : v)));

export function goToViewpoint(v: Viewpoint): void {
  const view = useViewStore.getState();
  if (v.floorId && useProjectStore.getState().doc.building.floors.some((f) => f.id === v.floorId)) view.setActiveFloor(v.floorId);
  view.setCameraMode(v.mode);
  useCameraStore.getState().setFov(v.fov);
  // the controls of the new mode mount first and pick their own start
  requestAnimationFrame(() => requestAnimationFrame(() => cameraBridge.set?.(v.position, v.target)));
}
