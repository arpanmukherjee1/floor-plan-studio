import { useStudioStore } from '../objects/state/studioStore';
import { useProjectStore } from '../state/projectStore';
import { useSelectionStore, type Tool } from '../state/selectionStore';
import { useViewStore, type ViewStore } from '../state/viewStore';
import type { CameraMode, Id, Project, Vec2 } from '../types/model';

/**
 * Where the person was: screen, storey, zoom, camera, a half-drawn wall. Personal and small, so it sits in
 * localStorage and not in the project. The document itself is saved by autosave.ts, scans by scan/saved.
 */

const KEY = 'floorplan-workspace';
const DEBOUNCE_MS = 300;

export interface RememberedCamera {
  position: [number, number, number];
  target: [number, number, number];
  mode: CameraMode;
  floorId: Id | null;
}

interface Workspace {
  projectId: Id;
  view: Pick<ViewStore, 'mode' | 'activeFloorId' | 'twoD' | 'threeD' | 'notesPanelOpen'>;
  /** Points clicked so far with a drawing tool. */
  drawing?: { tool: Tool; points: Vec2[] };
  /** Open in the Object Studio. */
  objectId?: Id;
  camera?: RememberedCamera;
}

let camera: RememberedCamera | undefined;
let cameraToRestore: RememberedCamera | undefined;

/** Called by the 3D view, which knows the camera; this file must stay free of three.js. */
export function rememberCamera(at: RememberedCamera): void {
  camera = at;
  save();
}

/** The camera from before the reload; once, and only if the same kind of view of the same storey is showing. */
export function takeRememberedCamera(): RememberedCamera | undefined {
  const at = cameraToRestore;
  cameraToRestore = undefined;
  const { threeD, activeFloorId } = useViewStore.getState();
  return at && at.mode === threeD.cameraMode && at.floorId === activeFloorId ? at : undefined;
}

export function restoreWorkspace(project: Project): void {
  const saved = read();
  if (!saved || saved.projectId !== project.id) return;
  const { view, drawing, objectId } = saved;
  const hasFloor = project.building.floors.some((f) => f.id === view.activeFloorId);
  const now = useViewStore.getState();
  useViewStore.setState({
    mode: view.mode,
    activeFloorId: hasFloor ? view.activeFloorId : now.activeFloorId,
    twoD: hasFloor ? { ...now.twoD, ...view.twoD } : now.twoD,
    threeD: { ...now.threeD, ...view.threeD, render: 'live' }, // a photo takes minutes; never start one unasked
    notesPanelOpen: view.notesPanelOpen,
  });
  if (drawing?.points.length && hasFloor) {
    // the walls of one drawing are one undo step, as when they are drawn without a break
    if (drawing.tool === 'wall') useProjectStore.getState().beginHistoryGroup();
    useSelectionStore.setState({ tool: drawing.tool, draftWall: drawing.points });
  }
  if (objectId && project.customObjects.some((o) => o.id === objectId)) useStudioStore.getState().open(objectId);
  camera = cameraToRestore = saved.camera;
}

export function startWorkspaceMemory(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(save, DEBOUNCE_MS);
  };
  const stops = [useViewStore.subscribe(later), useSelectionStore.subscribe(later), useStudioStore.subscribe(later)];
  window.addEventListener('pagehide', save);
  return () => {
    clearTimeout(timer);
    stops.forEach((stop) => stop());
    window.removeEventListener('pagehide', save);
  };
}

function save(): void {
  const { meta, bootstrapped } = useProjectStore.getState();
  if (!bootstrapped) return;
  const { mode, activeFloorId, twoD, threeD, notesPanelOpen } = useViewStore.getState();
  const { tool, draftWall } = useSelectionStore.getState();
  const workspace: Workspace = {
    projectId: meta.id,
    view: { mode, activeFloorId, twoD, threeD, notesPanelOpen },
    drawing: draftWall?.length ? { tool, points: draftWall } : undefined,
    objectId: useStudioStore.getState().objectId ?? undefined,
    camera,
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(workspace));
  } catch {
    // private mode or a full disk: then a reload starts at the plan
  }
}

function read(): Workspace | null {
  try {
    const w = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Workspace | null;
    return w?.projectId && w.view ? w : null;
  } catch {
    return null;
  }
}
