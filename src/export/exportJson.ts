import { migrate } from '../persistence/migrations/migrate';
import { getRepository } from '../persistence/repo';
import { useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import type { Project } from '../types/model';
import { projectSchema } from '../validation/projectSchema';
import { downloadText, slug } from './fileio';

export function projectToJson(): string {
  return JSON.stringify(useProjectStore.getState().toProject(), null, 2);
}

export function exportProjectJson(): void {
  const p = useProjectStore.getState().toProject();
  downloadText(`${slug(p.name)}.floorplan.json`, JSON.stringify(p, null, 2));
}

/** Parse, migrate, validate, and load a project from JSON text. */
export function importProjectFromText(text: string): { ok: boolean; error?: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Not valid JSON' };
  }

  let migrated: Project;
  try {
    migrated = migrate(raw);
  } catch {
    return { ok: false, error: 'Unsupported or corrupt project file' };
  }

  const parsed = projectSchema.safeParse(migrated);
  if (!parsed.success) {
    return { ok: false, error: 'This file is not a valid floor-plan project' };
  }

  useProjectStore.getState().loadProject(migrated);
  useViewStore.getState().init(migrated);
  useProjectStore.getState().setBootstrapped(true);
  void getRepository().saveProject(migrated);
  void getRepository().setSetting('lastOpenedProjectId', migrated.id);
  return { ok: true };
}
