import { BUILTIN_MATERIALS } from '../../catalog/materials';
import { defaultSite } from '../../lib/factory';
import type { MaterialDef } from '../../types/model';

/** v2: photo-textured materials, custom objects and the outdoor site. */
export function toV2(p: Record<string, unknown>): Record<string, unknown> {
  // Built-ins are copied into each project, so refresh them to pick up textures; keep the user's own.
  const builtin = new Set(BUILTIN_MATERIALS.map((m) => m.id));
  const own = ((p.materials as MaterialDef[] | undefined) ?? []).filter((m) => !builtin.has(m.id));
  return {
    ...p,
    materials: [...structuredClone(BUILTIN_MATERIALS), ...own],
    customObjects: p.customObjects ?? [],
    site: { ...defaultSite(), ...((p.site as object | undefined) ?? {}) },
  };
}
