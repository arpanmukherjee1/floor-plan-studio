import { useEffect, type RefObject } from 'react';
import type { Group, Mesh } from 'three';
import { useThree } from '@react-three/fiber';
import { addItemTo } from '../../components/panels/itemActions';
import { dot, normalize, sub } from '../../geometry/vec';
import { faceAt, wallFaces } from '../../geometry/wallFinishes';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { EntityRef, Floor, Id, ItemSource } from '../../types/model';
import { sameRef, useEditStore, type Surface } from './editStore';
import { applyFinish, finishTarget } from './finishes';
import { obstacles } from './obstacles';
import { aim, hits, pick, type Pick } from './pick';
import { sideOf } from './placement';
import { findByRef, measure } from './sceneRefs';
import { moveSession, openingAt, openingSession, placeAt, rotateSession, type Session } from './sessions';

export interface Hover {
  ref: EntityRef;
  surface: Surface | null;
  along: number | null;
}

const CLICK_SLOP = 5; // px of travel that still counts as a click

interface Options {
  root: RefObject<Group | null>;
  ring: RefObject<Mesh | null>;
  ghost: RefObject<Group | null>;
  source: ItemSource | null;
  setHover: (h: Hover | null) => void;
}

const floorsNow = () => useProjectStore.getState().doc.building.floors;
const floorNow = () => getFloor(useProjectStore.getState().doc, useViewStore.getState().activeFloorId);

/** Face of the wall or room that was hit; falls back to geometry when the shell didn't tag it. */
function surfaceOf(p: Pick): Surface | null {
  if (p.ref?.type === 'room') return p.surface === 'ceiling' ? 'ceiling' : 'floor';
  if (p.ref?.type !== 'wall') return null;
  if (p.surface === 'left' || p.surface === 'right') return p.surface;
  const wall = floorsNow().flatMap((f) => f.walls).find((w) => w.id === p.ref!.id);
  return wall ? sideOf({ x: p.point.x, y: p.point.z }, wall) : null;
}

/** How far along its wall a face was hit, from the wall's start. */
function alongOf(p: Pick): number | null {
  if (p.ref?.type !== 'wall') return null;
  const wall = floorsNow().flatMap((f) => f.walls).find((w) => w.id === p.ref!.id);
  return wall ? dot(sub({ x: p.point.x, y: p.point.z }, wall.start), normalize(sub(wall.end, wall.start))) : null;
}

/** Make the floor that owns an entity active, so the panels and actions address it (all-floors view). */
function activateFloorOf(ref: EntityRef) {
  if (ref.type === 'zone' || ref.type === 'fence' || ref.type === 'marking') return;
  const { type } = ref;
  const entities = (f: Floor): { id: Id }[] =>
    ({ item: f.items, wall: f.walls, room: f.rooms, opening: f.openings, note: f.notes, servicePoint: f.services?.points ?? [], member: f.structure ?? [] })[type];
  const owner = floorsNow().find((f) => entities(f).some((x) => x.id === ref.id));
  if (owner && owner.id !== floorNow()?.id) useViewStore.getState().setActiveFloor(owner.id);
}

/** Position of the wall stretch under the pointer; constant over the stretch, so hovering doesn't redraw. */
function stretchStart(p: Pick): number | null {
  const floor = floorsNow().find((f) => f.walls.some((w) => w.id === p.ref?.id));
  const wall = floor?.walls.find((w) => w.id === p.ref?.id);
  const side = surfaceOf(p);
  if (!floor || !wall || (side !== 'left' && side !== 'right')) return null;
  const face = faceAt(wallFaces(floor, wall), side, alongOf(p));
  return face ? (face.from + face.to) / 2 : null;
}

function paint(p: Pick, materialId: string) {
  if (!p.ref) return;
  activateFloorOf(p.ref);
  const floor = floorNow();
  const target = finishTarget(p.ref, surfaceOf(p), alongOf(p), floor, useProjectStore.getState().doc.customObjects);
  if (!floor || !target) return;
  if (target.kind === 'item' && p.slot) target.slot = p.slot;
  applyFinish(floor.id, target, materialId);
}

function select(p: Pick | null, additive: boolean) {
  const sel = useSelectionStore.getState();
  if (!p?.ref) return sel.clearSelection();
  activateFloorOf(p.ref);
  useEditStore.getState().setSurface(surfaceOf(p), alongOf(p));
  if (additive) sel.toggleSelect(p.ref);
  else if (sel.selection.length !== 1 || !sameRef(sel.selection[0], p.ref)) sel.select([p.ref]);
}

/**
 * Mouse, touch and drag-and-drop on the 3D canvas. Plain DOM listeners in the capture phase, so a drag on
 * an item can switch the orbit controls off before they see the event.
 */
export function useEditPointer({ root, ring, ghost, source, setHover }: Options) {
  const { camera, gl, invalidate, events } = useThree();
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;

  useEffect(() => {
    const canvas = gl.domElement;
    const el = (events.connected as HTMLElement | undefined) ?? canvas;
    let session: Session | null = null;
    let down: { x: number; y: number } | null = null;
    let last: Hover | null = null;
    let queued = 0;
    let landing: ReturnType<typeof placeAt> = null;
    let blockedBy: ReturnType<typeof obstacles> | null = null;

    const cursor = (c: string) => (canvas.style.cursor = c);
    const rayAt = (x: number, y: number) => aim(camera, canvas, x, y);
    const under = (skip?: Parameters<typeof pick>[1]) => (root.current ? pick(root.current, skip) : null);

    const showHover = (p: Pick | null) => {
      const next = p?.ref ? { ref: p.ref, surface: surfaceOf(p), along: stretchStart(p) } : null;
      if (next?.surface === last?.surface && next?.along === last?.along && (next === last || sameRef(next?.ref, last?.ref))) return;
      last = next;
      setHover(next);
      invalidate();
    };

    const moveGhost = (x: number, y: number, alt: boolean) => {
      const g = ghost.current;
      const floor = floorNow();
      if (!g || !source || !floor || !root.current) return;
      const extent = measure(g.children[0] ?? g);
      const ray = rayAt(x, y);
      landing = extent && placeAt(source, extent, floor, ray, under(), useEditStore.getState().placingRotation, alt);
      g.visible = !!landing;
      if (!landing || !extent) return invalidate();
      g.position.set(landing.x, floor.elevation + landing.y, landing.z);
      g.rotation.y = -landing.r;
      blockedBy ??= obstacles(root.current, floor);
      useEditStore.getState().setBlocked(blockedBy(extent, landing.x, landing.y, landing.z, landing.r));
      invalidate();
    };

    const place = (keepPlacing: boolean) => {
      const floor = floorNow();
      if (!landing || !source || !floor) return;
      const id = addItemTo(floor, source, { position: { x: landing.x, y: landing.y, z: landing.z }, rotationY: landing.r, scale: { x: 1, y: 1, z: 1 } });
      blockedBy = null;
      if (keepPlacing) return;
      useSelectionStore.getState().stopPlacing();
      useSelectionStore.getState().select([{ type: 'item', id }]);
    };

    /** Pressing on the ring or on a selected item starts a gesture; anything else is left to the orbit controls. */
    const startSession = (): Session | null => {
      const floor = floorNow();
      const { selection, tool } = useSelectionStore.getState();
      if (!root.current || !floor || tool !== 'select' || useEditStore.getState().brushMaterialId) return null;
      const opening = selection.length === 1 && selection[0].type === 'opening' ? floor.openings.find((o) => o.id === selection[0].id) : undefined;
      if (opening) {
        const hit = under();
        const wall = floor.walls.find((w) => w.id === opening.hostWallId);
        return hit && wall && sameRef(hit.ref, selection[0]) ? openingSession(opening, wall, floor, hit.point.clone()) : null;
      }
      const single = selection.length === 1 ? floor.items.find((i) => i.id === selection[0].id) : undefined;
      if (!single || single.locked) return null;
      const o = findByRef(root.current, { type: 'item', id: single.id });
      if (!o || !measure(o)) return null;
      const p = under();
      if (p && sameRef(p.ref, selection[0])) return moveSession(root.current, o, single, floor, p.point.clone());
      const onRing = hits(ring.current);
      return onRing ? rotateSession(root.current, o, single, floor, onRing) : null;
    };

    const onDown = (e: PointerEvent) => {
      if (e.target !== canvas || e.button !== 0 || !e.isPrimary) return;
      down = { x: e.clientX, y: e.clientY };
      rayAt(e.clientX, e.clientY);
      session = startSession();
      if (session) {
        if (controls) controls.enabled = false;
        cursor('grabbing');
      }
    };

    const travelled = (e: PointerEvent) => !!down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP;
    let dragging = false;

    const onMove = (e: PointerEvent) => {
      if (session) {
        dragging ||= travelled(e);
        if (!dragging) return;
        session.move(rayAt(e.clientX, e.clientY), (skip) => under(skip), { alt: e.altKey, shift: e.shiftKey });
        showHover(null);
        invalidate();
        return;
      }
      if (e.target !== canvas || e.buttons || queued) return;
      const { clientX, clientY, altKey } = e;
      queued = requestAnimationFrame(() => {
        queued = 0;
        const { tool, selection } = useSelectionStore.getState();
        if (tool === 'place') {
          cursor('copy');
          showHover(null);
          return moveGhost(clientX, clientY, altKey);
        }
        rayAt(clientX, clientY);
        if (hits(ring.current)) return void cursor('grab');
        const p = under();
        if (tool === 'door' || tool === 'window') {
          const floor = floorNow();
          const next = floor ? openingAt(tool, p, floor) : null;
          cursor(next ? 'copy' : '');
          useEditStore.getState().setOpeningPreview(next);
        }
        showHover(tool === 'select' ? p : null);
        const brush = useEditStore.getState().brushMaterialId;
        cursor(!p?.ref || tool !== 'select' ? '' : brush ? 'crosshair' : selection.some((r) => (r.type === 'item' || r.type === 'opening') && sameRef(r, p.ref)) ? 'move' : 'pointer');
      });
    };

    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const clicked = !dragging && !travelled(e);
      if (session) {
        if (dragging) session.commit();
        session = null;
        if (controls) controls.enabled = true;
        cursor('');
      }
      dragging = false;
      down = null;
      if (!clicked || e.type === 'pointercancel') return;
      rayAt(e.clientX, e.clientY);
      const { tool } = useSelectionStore.getState();
      if (tool === 'place') {
        moveGhost(e.clientX, e.clientY, e.altKey);
        place(e.shiftKey);
      } else if (tool === 'door' || tool === 'window') {
        const floor = floorNow();
        const next = floor ? openingAt(tool, under(), floor) : null;
        if (!floor || !next) return;
        const id = useProjectStore.getState().addOpening(floor.id, next);
        useEditStore.getState().setOpeningPreview(null);
        if (e.shiftKey) return; // keep adding
        useSelectionStore.getState().setTool('select');
        useSelectionStore.getState().select([{ type: 'opening', id }]);
      } else if (tool === 'select') {
        const brush = useEditStore.getState().brushMaterialId;
        const p = under();
        if (brush && p) paint(p, brush);
        else if (!hits(ring.current) || p?.ref?.type === 'item') select(p, e.shiftKey);
      }
      invalidate();
    };

    // Escape while dragging puts the item back
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !session) return;
      e.stopImmediatePropagation();
      session.cancel();
      session = null;
      down = null;
      dragging = false;
      if (controls) controls.enabled = true;
      invalidate();
    };

    // material swatches and catalog cards dragged in from the panel
    const onDragOver = (e: DragEvent) => {
      const material = useEditStore.getState().dragMaterialId;
      if (!material && !source) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'copy';
      if (source && !material) return moveGhost(e.clientX, e.clientY, e.altKey);
      rayAt(e.clientX, e.clientY);
      showHover(under());
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      const edit = useEditStore.getState();
      if (edit.dragMaterialId) {
        rayAt(e.clientX, e.clientY);
        const p = under();
        if (p) paint(p, edit.dragMaterialId);
        edit.setDragMaterial(null);
        showHover(null);
      } else {
        moveGhost(e.clientX, e.clientY, e.altKey);
        place(false);
      }
    };
    const onLeave = () => showHover(null);

    // R turns the ghost at once instead of on the next mouse move
    const stopTurn = useEditStore.subscribe((s, prev) => {
      const g = ghost.current;
      if (!landing || !g || s.placingRotation === prev.placingRotation) return;
      landing = { ...landing, r: landing.r + s.placingRotation - prev.placingRotation };
      g.rotation.y = -landing.r;
      invalidate();
    });

    el.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey, true);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('dragover', onDragOver);
    el.addEventListener('dragleave', onLeave);
    el.addEventListener('drop', onDrop);
    return () => {
      stopTurn();
      session?.cancel();
      if (session && controls) controls.enabled = true;
      cancelAnimationFrame(queued);
      cursor('');
      setHover(null);
      el.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey, true);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('dragover', onDragOver);
      el.removeEventListener('dragleave', onLeave);
      el.removeEventListener('drop', onDrop);
    };
  }, [camera, controls, events, ghost, gl, invalidate, ring, root, setHover, source]);
}
