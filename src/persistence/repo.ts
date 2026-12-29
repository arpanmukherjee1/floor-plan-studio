import { IndexedDbRepository } from './indexeddb/IndexedDbRepository';
import type { Repository } from './Repository';

let instance: Repository | null = null;

/** Singleton accessor for the active repository implementation. */
export function getRepository(): Repository {
  if (!instance) instance = new IndexedDbRepository();
  return instance;
}
