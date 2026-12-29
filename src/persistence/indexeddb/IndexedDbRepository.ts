import type { Project, ProjectSummary } from '../../types/model';
import { migrate } from '../migrations/migrate';
import type { Repository } from '../Repository';
import { getDb } from './db';

function toSummary(p: Project): ProjectSummary {
  return {
    id: p.id,
    name: p.name,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    thumbnailDataUrl: p.thumbnailDataUrl,
  };
}

export class IndexedDbRepository implements Repository {
  async listProjects(): Promise<ProjectSummary[]> {
    const db = await getDb();
    const all = await db.getAll('projects');
    return all.map(toSummary).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getProject(id: string): Promise<Project | undefined> {
    const db = await getDb();
    const raw = await db.get('projects', id);
    return raw ? migrate(raw) : undefined;
  }

  async saveProject(project: Project): Promise<void> {
    const db = await getDb();
    await db.put('projects', project);
  }

  async deleteProject(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('projects', id);
  }

  async putAssetBlob(id: string, blob: Blob): Promise<void> {
    const db = await getDb();
    await db.put('assetBlobs', blob, id);
  }

  async getAssetBlob(id: string): Promise<Blob | undefined> {
    const db = await getDb();
    return db.get('assetBlobs', id);
  }

  async deleteAssetBlob(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('assetBlobs', id);
  }

  async getSetting<T>(key: string): Promise<T | undefined> {
    const db = await getDb();
    return (await db.get('settings', key)) as T | undefined;
  }

  async setSetting<T>(key: string, value: T): Promise<void> {
    const db = await getDb();
    await db.put('settings', value, key);
  }

  async clearAll(): Promise<void> {
    const db = await getDb();
    await Promise.all([db.clear('projects'), db.clear('assetBlobs'), db.clear('settings')]);
  }

  async estimateUsage(): Promise<{ usage: number; quota: number } | null> {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const e = await navigator.storage.estimate();
      return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
    }
    return null;
  }
}
