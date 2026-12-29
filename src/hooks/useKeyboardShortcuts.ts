import { useEffect } from 'react';
import {
  copySelection,
  deleteSelection,
  duplicateSelection,
  nudgeSelection,
  pasteClipboard,
  rotateSelection,
} from '../components/panels/itemActions';
import { useEditStore } from '../render3d/edit/editStore';
import { useProjectStore } from '../state/projectStore';
import { useSelectionStore, type Tool } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.matches?.('input:not([type=range], [type=checkbox], [type=color]), textarea, select') || el.isContentEditable);
}

/** Step back one level: stop drawing, stop placing, put the brush down, then deselect. */
function handleEscape() {
  const sel = useSelectionStore.getState();
  const edit = useEditStore.getState();
  if (sel.draftWall) {
    sel.setDraftWall(null);
    useProjectStore.getState().endHistoryGroup();
  } else if (sel.tool === 'place') {
    sel.stopPlacing();
  } else if (edit.replacingItemId) {
    edit.setReplacing(null);
  } else if (edit.brushMaterialId) {
    edit.setBrush(null);
  } else {
    sel.clearSelection();
    sel.setTool('select');
  }
}

function rotate(sign: number) {
  const edit = useEditStore.getState();
  if (useSelectionStore.getState().tool === 'place') edit.setPlacingRotation(edit.placingRotation + (sign * Math.PI) / 12);
  else rotateSelection(sign * 15);
}

const TOOL_KEYS: Record<string, Tool> = { v: 'select', w: 'wall', d: 'door', n: 'window', p: 'note', h: 'pan' };
const TOOLS_3D = new Set<Tool>(['select', 'door', 'window', 'note']);
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The plan, and the orbit view with 3D editing on, share the editing keys. Walking uses WASD instead. */
function canEdit(): boolean {
  const { mode, threeD } = useViewStore.getState();
  return mode === 'design' || (mode === 'walkthrough' && threeD.editing && threeD.cameraMode === 'orbit' && threeD.render === 'live');
}

/** Global keyboard shortcuts. */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const vs = useViewStore.getState();
      const editing = canEdit();

      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        const ps = useProjectStore.getState();
        if (k === 'z') {
          e.preventDefault();
          if (e.shiftKey) ps.redo();
          else ps.undo();
        } else if (k === 'y') {
          e.preventDefault();
          ps.redo();
        } else if (editing && k === 'c') {
          copySelection();
        } else if (editing && k === 'v') {
          pasteClipboard();
        } else if (editing && k === 'd') {
          e.preventDefault();
          duplicateSelection();
        }
        return;
      }

      if (e.key === '?') return vs.toggleHelp();
      if (e.key === 'Escape' && vs.helpOpen) return vs.setHelp(false);
      if (!editing) return;

      const key = e.key.toLowerCase();
      if (e.key === 'Escape') handleEscape();
      else if (TOOL_KEYS[key] && (vs.mode === 'design' || TOOLS_3D.has(TOOL_KEYS[key]))) useSelectionStore.getState().setTool(TOOL_KEYS[key]);
      else if (key === 'r') rotate(e.shiftKey ? -1 : 1);
      else if (ARROWS[e.key] && useSelectionStore.getState().selection.length) {
        e.preventDefault();
        const step = e.shiftKey ? 0.01 : 0.05;
        nudgeSelection(ARROWS[e.key][0] * step, ARROWS[e.key][1] * step);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
