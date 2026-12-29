import type { Id } from '../types/model';

/** Generate a unique id. Wrapped so it can be swapped (e.g. for a backend) later. */
export function newId(): Id {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback (should not happen in target environments).
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
