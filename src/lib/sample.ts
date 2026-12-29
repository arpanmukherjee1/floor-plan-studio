import { createEmptyProject } from './factory';
import { getRepository } from '../persistence/repo';
import { createSampleProject } from '../sample/sampleProject';
import { useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import type { Project } from '../types/model';

function activate(p: Project): void {
  useProjectStore.getState().loadProject(p);
  useViewStore.getState().init(p);
  useSelectionStore.getState().clearSelection();
  useProjectStore.getState().setBootstrapped(true);
  void getRepository().saveProject(p);
  void getRepository().setSetting('lastOpenedProjectId', p.id);
}

/** Load the sample apartment as the current project (and persist it). */
export function openSampleProject(): void {
  activate(createSampleProject());
}

/** Start a fresh, empty project. */
export function openBlankProject(): void {
  activate(createEmptyProject());
}
