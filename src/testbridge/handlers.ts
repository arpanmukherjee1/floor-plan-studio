import { BoxGeometry, Mesh, MeshStandardMaterial, Scene } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createEmptyProject } from '../lib/factory';
import { getRepository } from '../persistence/repo';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useSelectionStore, type Tool } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import { cameraBridge } from '../render3d/cameras/cameraBridge';
import { migrate } from '../persistence/migrations/migrate';
import { createSampleProject } from '../sample/sampleProject';
import { createShowHome } from '../sample/showHome';
import { fpState } from '../render3d/fpState';
import type { CameraMode, EditorMode, Quality, Units } from '../types/model';
import { registerDebug } from './debugApi';

/**
 * Registers the E2E debug handlers (window.__floorplan.call('name', ...)).
 * Tests assert on the real store state and drive a few imperative helpers.
 */
export function registerDebugHandlers(): void {
  registerDebug('getState', () => {
    const ps = useProjectStore.getState();
    const vs = useViewStore.getState();
    const sel = useSelectionStore.getState();
    const floor = getFloor(ps.doc, vs.activeFloorId);
    return {
      bootstrapped: ps.bootstrapped,
      projectId: ps.meta.id,
      name: ps.meta.name,
      saveStatus: ps.saveStatus,
      lastSavedAt: ps.lastSavedAt,
      mode: vs.mode,
      cameraMode: vs.threeD.cameraMode,
      quality: vs.threeD.quality,
      units: ps.settings.units,
      floors: ps.doc.building.floors.length,
      activeFloorId: vs.activeFloorId,
      activeFloorName: floor?.name ?? null,
      walls: floor?.walls.length ?? 0,
      rooms: floor?.rooms.length ?? 0,
      openings: floor?.openings.length ?? 0,
      items: floor?.items.length ?? 0,
      pinnedNotes: floor?.notes.length ?? 0,
      projectNotes: ps.doc.projectNotes.length,
      uploadedAssets: ps.doc.uploadedAssets.length,
      selection: sel.selection.length,
      tool: sel.tool,
      canUndo: ps.past.length > 0,
      canRedo: ps.future.length > 0,
    };
  });

  registerDebug('addWall', (x1, z1, x2, z2) => {
    const fid = useViewStore.getState().activeFloorId;
    if (!fid) return null;
    return useProjectStore.getState().addWall(fid, {
      start: { x: Number(x1), y: Number(z1) },
      end: { x: Number(x2), y: Number(z2) },
    });
  });

  registerDebug('undo', () => useProjectStore.getState().undo());
  registerDebug('redo', () => useProjectStore.getState().redo());
  registerDebug('setUnits', (u) => useProjectStore.getState().setUnits(u as Units));
  registerDebug('setMode', (m) => useViewStore.getState().setMode(m as EditorMode));
  registerDebug('setCameraMode', (m) => useViewStore.getState().setCameraMode(m as CameraMode));
  registerDebug('setQuality', (q) => useViewStore.getState().setQuality(q as Quality));
  registerDebug('toggleShowAll', () => useViewStore.getState().toggleShowAllFloors());
  registerDebug('toggleRoof', () => useViewStore.getState().toggleRoof());
  // --- snapshots (scripts/snap.mjs)
  registerDebug('loadProject', (p) => {
    const project = p === 'home' ? createShowHome() : p ? migrate(p) : createSampleProject();
    useProjectStore.getState().loadProject(project);
    useViewStore.getState().init(project);
  });
  registerDebug('getProject', () => useProjectStore.getState().toProject());
  registerDebug('cameraReady', () => !!cameraBridge.set);
  registerDebug('setCamera', (p, t) => cameraBridge.set?.(p as [number, number, number], t as [number, number, number]));
  registerDebug('cameraView', () => cameraBridge.get?.() ?? null);
  registerDebug('sceneReady', () => cameraBridge.ready);
  registerDebug('setRender', (r) => useViewStore.getState().setRender(r as 'live' | 'photo'));
  registerDebug('photoSamples', () => cameraBridge.photoSamples);
  registerDebug('cameraPos', () => ({ x: fpState.x, y: fpState.y, z: fpState.z, initialized: fpState.initialized }));
  registerDebug('setActiveFloor', (id) => useViewStore.getState().setActiveFloor(String(id)));
  registerDebug('addFloor', () => useProjectStore.getState().addFloor());
  registerDebug('setTool', (t) => useSelectionStore.getState().setTool(t as Tool));
  registerDebug('finishWall', () => {
    useProjectStore.getState().endHistoryGroup();
    useSelectionStore.getState().setDraftWall(null);
  });

  // Center the world origin in the canvas at a known zoom (deterministic clicks in tests).
  registerDebug('centerView', () => {
    const el = document.querySelector('[data-testid="canvas-2d"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    useViewStore.getState().setView2D({ panX: r.width / 2, panY: r.height / 2, zoom: 48 });
    return true;
  });

  // Convert a world (x, z) coordinate to a client pixel position, for canvas clicks in tests.
  registerDebug('worldToClient', (x, z) => {
    const el = document.querySelector('[data-testid="canvas-2d"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const v = useViewStore.getState().twoD;
    return { x: r.left + Number(x) * v.zoom + v.panX, y: r.top + Number(z) * v.zoom + v.panY };
  });

  // Produce a tiny valid GLB (a cube) as base64 — used by the upload E2E.
  registerDebug('makeCubeGlbBase64', async () => {
    const scene = new Scene();
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0xff8800 }));
    mesh.position.y = 0.5;
    scene.add(mesh);
    const glb = await new Promise<ArrayBuffer>((resolve, reject) => {
      new GLTFExporter().parse(scene, (r) => resolve(r as ArrayBuffer), reject, { binary: true });
    });
    const bytes = new Uint8Array(glb);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  });

  registerDebug('projectNotesInfo', () =>
    useProjectStore.getState().doc.projectNotes.map((n) => ({
      type: n.type,
      title: n.title,
      body: n.body,
      items: (n.items ?? []).map((i) => ({ text: i.text, done: i.done })),
    })),
  );

  registerDebug('firstItem', () => {
    const ps = useProjectStore.getState();
    const floor = getFloor(ps.doc, useViewStore.getState().activeFloorId);
    const it = floor?.items[0];
    return it
      ? {
          id: it.id,
          source: it.source.kind,
          rotationY: it.transform.rotationY,
          scale: it.transform.scale.x,
          x: it.transform.position.x,
          z: it.transform.position.z,
          params: it.params ?? {},
          material: it.materialOverrides?.body ?? null,
        }
      : null;
  });

  registerDebug('reset', async () => {
    const repo = getRepository();
    await repo.clearAll();
    const p = createEmptyProject();
    await repo.saveProject(p);
    await repo.setSetting('lastOpenedProjectId', p.id);
    useProjectStore.getState().loadProject(p);
    useViewStore.getState().init(p);
    useProjectStore.getState().setBootstrapped(true);
    return p.id;
  });
}
