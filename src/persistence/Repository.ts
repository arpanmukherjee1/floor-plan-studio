import type { Project, ProjectSummary } from '../types/model';

/**
 * Storage abstraction. The app talks only to this interface, so the IndexedDB
 * implementation can later be swapped for (or complemented by) a backend.
 */
export interface Repository {
  listProjects(): Promise<ProjectSummary[]>;
  getProject(id: string): Promise<Project | undefined>;
  saveProject(project: Project): Promise<void>;
  deleteProject(id: string): Promise<void>;

  putAssetBlob(id: string, blob: Blob): Promise<void>;
  getAssetBlob(id: string): Promise<Blob | undefined>;
  deleteAssetBlob(id: string): Promise<void>;

  getSetting<T>(key: string): Promise<T | undefined>;
  setSetting<T>(key: string, value: T): Promise<void>;

  clearAll(): Promise<void>;
  estimateUsage(): Promise<{ usage: number; quota: number } | null>;
}
