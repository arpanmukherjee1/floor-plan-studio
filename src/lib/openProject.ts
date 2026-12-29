import { getRepository } from '../persistence/repo';
import { createShowHome } from '../sample/showHome';
import { useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import type { Id, Project, ProjectSummary } from '../types/model';
import { createEmptyProject } from './factory';

/** Make a project the current one. The one on screen is saved first, so it can be opened again. */
export function openProject(p: Project): void {
  const repo = getRepository();
  const store = useProjectStore.getState();
  if (store.bootstrapped) void repo.saveProject(store.toProject());
  store.loadProject(p);
  useViewStore.getState().init(p);
  useSelectionStore.getState().clearSelection();
  store.setBootstrapped(true);
  void repo.saveProject(p);
  void repo.setSetting('lastOpenedProjectId', p.id);
}

/** Load the furnished show home as the current project (and persist it). */
export const openSampleProject = (): void => openProject(createShowHome());

/** Start a fresh, empty project. */
export const openBlankProject = (): void => openProject(createEmptyProject());

/** Projects on this device other than the one on screen, latest first. */
export async function otherProjects(): Promise<ProjectSummary[]> {
  const current = useProjectStore.getState().toProject().id;
  return (await getRepository().listProjects()).filter((p) => p.id !== current);
}

export async function openStoredProject(id: Id): Promise<void> {
  const p = await getRepository().getProject(id);
  if (!p) throw new Error('This project is no longer stored here');
  openProject(p);
}
