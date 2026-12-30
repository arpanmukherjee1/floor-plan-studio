import { useEffect } from 'react';
import { createEmptyProject } from '../lib/factory';
import { startAutosave } from '../persistence/autosave';
import { getRepository } from '../persistence/repo';
import { restoreWorkspace, startWorkspaceMemory } from '../persistence/workspace';
import { useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import type { Project } from '../types/model';

/**
 * On mount: load the last-opened project from IndexedDB (or the most recent, or create a
 * fresh one), push it into the stores, then start autosave. Sets `bootstrapped` when ready.
 */
export function useProjectBootstrap(): void {
  useEffect(() => {
    let cancelled = false;
    let stopAutosave: (() => void) | null = null;

    (async () => {
      const repo = getRepository();
      let project: Project | undefined;
      try {
        const lastId = await repo.getSetting<string>('lastOpenedProjectId');
        if (lastId) project = await repo.getProject(lastId);
        if (!project) {
          const list = await repo.listProjects();
          if (list[0]) project = await repo.getProject(list[0].id);
        }
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error('[bootstrap] load failed', e);
      }

      if (!project) {
        project = createEmptyProject();
        try {
          await repo.saveProject(project);
          await repo.setSetting('lastOpenedProjectId', project.id);
        } catch (e) {
          // eslint-disable-next-line no-console
          console.error('[bootstrap] initial save failed', e);
        }
      }

      if (cancelled) return;
      useProjectStore.getState().loadProject(project);
      useViewStore.getState().init(project);
      restoreWorkspace(project);
      useProjectStore.getState().setBootstrapped(true);
      const stops = [startAutosave(), startWorkspaceMemory()];
      stopAutosave = () => stops.forEach((stop) => stop());
    })();

    return () => {
      cancelled = true;
      if (stopAutosave) stopAutosave();
    };
  }, []);
}
