import { useEffect } from 'react';
import { deleteSelected, duplicateSelected } from './state/objectActions';
import { useStudioStore, type Gizmo } from './state/studioStore';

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
        }
        return;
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
