import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Project } from '../../types/model';

export interface FPSchema extends DBSchema {
  projects: {
    key: string;
    value: Project;
    indexes: { 'by-updated': string };
  };
  assetBlobs: {
    key: string;
    value: Blob;
  };
  settings: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = 'floorplan-studio';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<FPSchema>> | null = null;

export function getDb(): Promise<IDBPDatabase<FPSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<FPSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('projects')) {
          const store = db.createObjectStore('projects', { keyPath: 'id' });
          store.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('assetBlobs')) {
          db.createObjectStore('assetBlobs');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
      },
    });
  }
  return dbPromise;
}
