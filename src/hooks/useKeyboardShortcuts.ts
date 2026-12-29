import { useEffect } from 'react';
import { newId } from '../lib/id';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useSelectionStore, type Tool } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import type { PlacedItem } from '../types/model';

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

function selectedItemIds(): string[] {
  return useSelectionStore.getState().selection.filter((r) => r.type === 'item').map((r) => r.id);
}

function copySelection() {
  const fid = useViewStore.getState().activeFloorId;
  const floor = getFloor(useProjectStore.getState().doc, fid);
  if (!floor) return;
  const ids = new Set(selectedItemIds());
  const items = floor.items.filter((i) => ids.has(i.id)).map((i) => structuredClone(i));
  if (items.length) useSelectionStore.getState().setClipboard(items);
}

function pasteClipboard() {
  const fid = useViewStore.getState().activeFloorId;
  if (!fid) return;
  const clip = useSelectionStore.getState().clipboard;
  const ps = useProjectStore.getState();
  const newRefs = clip.map((src) => {
    const clone: PlacedItem = structuredClone(src);
    clone.id = newId();
    clone.transform.position.x += 0.5;
    clone.transform.position.z += 0.5;
    const { id, ...rest } = clone;
    void id;
    return { type: 'item' as const, id: ps.addItem(fid, rest) };
  });
  if (newRefs.length) useSelectionStore.getState().select(newRefs);
}

function duplicateSelection() {
  const fid = useViewStore.getState().activeFloorId;
  if (!fid) return;
  const ids = selectedItemIds();
  if (!ids.length) return;
  const newIds = useProjectStore.getState().duplicateItems(fid, ids);
  useSelectionStore.getState().select(newIds.map((id) => ({ type: 'item' as const, id })));
}

function rotateSelection(sign: number) {
  const fid = useViewStore.getState().activeFloorId;
  const ids = selectedItemIds();
  if (!fid || !ids.length) return;
  const ps = useProjectStore.getState();
  ps.beginHistoryGroup();
  for (const id of ids) {
    const it = getFloor(ps.doc, fid)?.items.find((x) => x.id === id);
    if (it) ps.updateItem(fid, id, { transform: { ...it.transform, rotationY: it.transform.rotationY + sign * (Math.PI / 12) } });
  }
  ps.endHistoryGroup();
}

function deleteSelection() {
  const fid = useViewStore.getState().activeFloorId;
  const sel = useSelectionStore.getState();
  if (fid && sel.selection.length) {
    const site = sel.selection.filter((r) => r.type === 'zone' || r.type === 'fence').map((r) => r.id);
    const project = useProjectStore.getState();
    project.beginHistoryGroup();
    if (site.length < sel.selection.length) project.deleteEntities(fid, sel.selection);
    if (site.length) project.removeSiteEntities(site);
    project.endHistoryGroup();
    sel.clearSelection();
  }
}

function handleEscape() {
  const sel = useSelectionStore.getState();
  if (sel.draftWall) {
    sel.setDraftWall(null);
    useProjectStore.getState().endHistoryGroup();
  } else if (sel.tool === 'place') {
    sel.stopPlacing();
  } else {
    sel.clearSelection();
    sel.setTool('select');
  }
}

const TOOL_KEYS: Record<string, Tool> = { v: 'select', w: 'wall', d: 'door', n: 'window', p: 'note', h: 'pan' };

/** Global keyboard shortcuts. Edit shortcuts apply only in design mode (3D uses WASD). */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const vs = useViewStore.getState();

      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 'z') {
          e.preventDefault();
          if (e.shiftKey) useProjectStore.getState().redo();
          else useProjectStore.getState().undo();
        } else if (k === 'y') {
          e.preventDefault();
          useProjectStore.getState().redo();
        } else if (k === 'c' && vs.mode === 'design') {
          copySelection();
        } else if (k === 'v' && vs.mode === 'design') {
          pasteClipboard();
        } else if (k === 'd' && vs.mode === 'design') {
          e.preventDefault();
          duplicateSelection();
        }
        return;
      }

      if (e.key === '?') {
        vs.toggleHelp();
        return;
      }
      if (e.key === 'Escape') {
        if (vs.helpOpen) vs.setHelp(false);
        else if (vs.mode === 'design') handleEscape();
        return;
      }

      if (vs.mode !== 'design') return; // 3D handles its own keys (WASD)

      const lower = e.key.toLowerCase();
      if (TOOL_KEYS[lower]) {
        useSelectionStore.getState().setTool(TOOL_KEYS[lower]);
      } else if (lower === 'r') {
        rotateSelection(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
