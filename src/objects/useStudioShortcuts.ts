import { useEffect } from 'react';
import { deleteSelected, duplicateSelected, groupSelected, nudgeSelected, ungroupSelected } from './state/objectActions';
import { useStudioStore, type Gizmo } from './state/studioStore';
import type { Vec3 } from '../types/model';

/** Arrows move sideways and in depth, Page up/down in height. */
const NUDGE: Record<string, Partial<Vec3>> = {
  ArrowLeft: { x: -1 }, ArrowRight: { x: 1 }, ArrowUp: { z: -1 }, ArrowDown: { z: 1 }, PageUp: { y: 1 }, PageDown: { y: -1 },
};
const GIZMO_KEYS: Record<string, Gizmo> = { q: 'select', w: 'translate', e: 'rotate', r: 'scale' };

/** Keys inside the studio. Undo/redo are handled app-wide (hooks/useKeyboardShortcuts). */
export function useStudioShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const s = useStudioStore.getState();
      if (!s.objectId || el?.matches('input:not([type=range]), textarea, select')) return;
      const key = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (key === 'd' && s.scope === 'parts') {
          e.preventDefault();
          duplicateSelected();
        } else if (key === 'g' && s.scope === 'parts') {
          e.preventDefault();
          if (e.shiftKey) ungroupSelected();
          else groupSelected();
        }
        return;
      }
      const nudge = NUDGE[e.key];
      if (nudge && s.scope === 'parts' && s.selected.length && !el?.matches('input')) {
        e.preventDefault();
        const k = s.snapStep * (e.shiftKey ? 10 : 1);
        return nudgeSelected({ x: (nudge.x ?? 0) * k, y: (nudge.y ?? 0) * k, z: (nudge.z ?? 0) * k });
      }
      if (GIZMO_KEYS[key]) s.set({ gizmo: GIZMO_KEYS[key] });
      else if (key === 'f') s.frame();
      else if (key === 'escape') {
        if (s.scope !== 'parts') s.setScope('parts');
        else s.select([]);
      } else if ((key === 'delete' || key === 'backspace') && s.scope === 'parts') deleteSelected();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
