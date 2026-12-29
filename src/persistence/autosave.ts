import { useProjectStore } from '../state/projectStore';
import { getRepository } from './repo';

const DEBOUNCE_MS = 600;

/**
 * Subscribes to document/settings/name changes and debounce-saves the project to IndexedDB.
 * Returns an unsubscribe function.
 */
export function startAutosave(): () => void {
  const repo = getRepository();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const save = async () => {
    if (timer) clearTimeout(timer);
    timer = null;
    try {
      const project = useProjectStore.getState().toProject();
      await repo.saveProject(project);
      await repo.setSetting('lastOpenedProjectId', project.id);
      if (!timer) useProjectStore.getState().setSaveStatus('saved', new Date().toISOString());
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('[autosave] failed', e);
      useProjectStore.getState().setSaveStatus('error');
    }
  };

  const schedule = () => {
    const st = useProjectStore.getState();
    if (!st.bootstrapped) return;
    st.setSaveStatus('saving');
    if (timer) clearTimeout(timer);
    timer = setTimeout(save, DEBOUNCE_MS);
  };

  // closing the tab or switching apps on a phone must not lose the last edit
  const onHide = () => {
    if (timer && document.visibilityState === 'hidden') void save();
  };
  document.addEventListener('visibilitychange', onHide);

  const unsub = useProjectStore.subscribe((state, prev) => {
    if (state.doc !== prev.doc || state.settings !== prev.settings || state.meta !== prev.meta) {
      schedule();
    }
  });

  return () => {
    unsub();
    document.removeEventListener('visibilitychange', onHide);
    if (timer) clearTimeout(timer);
  };
}
