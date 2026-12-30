import { SCHEMA_VERSION, type Project } from '../../types/model';
import { toV1 } from './v1';
import { toV2 } from './v2';
import { toV3 } from './v3';
import { toV4 } from './v4';

/**
 * Bring a stored/imported project up to the current schema version. Migrations are
 * applied sequentially; add `if (version < N) ...` blocks as the schema evolves.
 */
export function migrate(raw: unknown): Project {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid project data');
  let p = raw as Record<string, unknown>;
  let version = typeof p.schemaVersion === 'number' ? p.schemaVersion : 0;

  if (version < 1) {
    p = toV1(p);
    version = 1;
  }
  if (version < 2) {
    p = toV2(p);
    version = 2;
  }
  if (version < 3) {
    p = toV3(p);
    version = 3;
  }
  if (version < 4) {
    p = toV4(p);
    version = 4;
  }
  // future: if (version < 5) { p = toV5(p); version = 5; }

  p.schemaVersion = SCHEMA_VERSION;
  return p as unknown as Project;
}
