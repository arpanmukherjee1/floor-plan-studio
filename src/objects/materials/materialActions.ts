import { BUILTIN_MATERIALS, findMaterial } from '../../catalog/materials';
import { useProjectStore } from '../../state/projectStore';
import type { Id, MaterialDef } from '../../types/model';

/** Creating and changing project materials. Built-in ones are never altered: editing makes a copy. */

export type Pbr = NonNullable<MaterialDef['pbr']>;

const BUILTIN_IDS = new Set(BUILTIN_MATERIALS.map((m) => m.id));
export const isBuiltin = (id: Id) => BUILTIN_IDS.has(id) || id.startsWith('mat.fixed.'); // the lit finishes outside the palette

export const lookup = (id: Id): MaterialDef | undefined => findMaterial(useProjectStore.getState().doc.materials, id);

/** Copy of a material with an id of its own. */
export function copyMaterial(id: Id, patch: Partial<Omit<MaterialDef, 'id'>> = {}): Id {
  const base = lookup(id) ?? BUILTIN_MATERIALS[0];
  return useProjectStore.getState().addMaterial({ ...base, name: `${base.name} (custom)`, ...patch, id: undefined });
}

export function createMaterial(): Id {
  const baseColor = '#c9c4bb';
  return useProjectStore.getState().addMaterial({ name: 'New material', kind: 'pbr', category: 'other', flatColor: baseColor, pbr: { baseColor, roughness: 0.6, metalness: 0 } });
}

/** Photo texture sets in the bundle, named and scaled after the built-in material that uses them. */
export const TEXTURE_SETS: { set: string; label: string; tileSize: number; textureRotation: number }[] = (() => {
  const seen = new Map<string, { set: string; label: string; tileSize: number; textureRotation: number }>();
  for (const m of BUILTIN_MATERIALS) {
    const p = m.pbr;
    if (!p?.textureSet || seen.has(p.textureSet)) continue;
    const label = p.textureSet.replace(/_\d+$/, '').replace(/_/g, ' ');
    seen.set(p.textureSet, { set: p.textureSet, label: label[0].toUpperCase() + label.slice(1), tileSize: p.tileSize ?? 1, textureRotation: p.textureRotation ?? 0 });
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
})();
