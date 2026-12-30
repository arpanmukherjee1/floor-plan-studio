import type { CustomObject, Id, MaterialDef, TextureRef } from '../../types/model';
import { withPartIds } from '../../animation/objects/targets';
import { newId } from '../../lib/id';
import { projectSchema } from '../../validation/projectSchema';

/** The .json exchange format: one object with the materials and pictures it needs. Pure. */

export interface ObjectFile {
  format: 'floor-plan-studio/object';
  version: 1;
  object: CustomObject;
  materials: MaterialDef[];
  /** Uploaded textures by asset id, as data URLs. */
  textures: Record<Id, string>;
}

const MAPS = ['map', 'normalMap', 'roughnessMap'] as const;

export function uploadedTextures(materials: MaterialDef[]): Id[] {
  const ids = materials.flatMap((m) => MAPS.flatMap((k) => { const t = m.pbr?.[k]; return t?.kind === 'uploaded' ? [t.assetId] : []; }));
  return [...new Set(ids)];
}

export function packObject(object: CustomObject, all: MaterialDef[], builtin: (id: Id) => boolean, textures: Record<Id, string>): ObjectFile {
  const used = new Set(object.parts.map((p) => p.materialId));
  return { format: 'floor-plan-studio/object', version: 1, object, materials: all.filter((m) => used.has(m.id) && !builtin(m.id)), textures };
}

/** Check a parsed file and give everything new ids, so importing twice makes two independent objects. */
export function unpackObject(data: unknown): ObjectFile {
  const file = data as Partial<ObjectFile> | null;
  if (file?.format !== 'floor-plan-studio/object') throw new Error('This is not an Object Studio file');
  if (file.version !== 1) throw new Error('This file was made with a newer version');
  const object = projectSchema.shape.customObjects.element.safeParse(file.object);
  const materials = projectSchema.shape.materials.safeParse(file.materials ?? []);
  if (!object.success || !materials.success) throw new Error('The object file is damaged');

  const original = object.data as CustomObject;
  const partIds = new Map(original.parts.map((p) => [p.id, newId()]));
  const assetIds = new Map(Object.keys(file.textures ?? {}).map((id) => [id, newId()]));
  const materialIds = new Map(materials.data.map((m) => [m.id, newId()]));
  const ref = (t?: TextureRef): TextureRef | undefined =>
    t?.kind === 'uploaded' ? (assetIds.has(t.assetId) ? { kind: 'uploaded', assetId: assetIds.get(t.assetId)! } : undefined) : t;
  return {
    format: 'floor-plan-studio/object',
    version: 1,
    object: {
      ...original,
      id: newId(),
      parts: original.parts.map((p) => ({ ...p, id: partIds.get(p.id)!, materialId: materialIds.get(p.materialId) ?? p.materialId })),
      ...(original.animation && { animation: withPartIds(original.animation, partIds) }),
    },
    materials: (materials.data as MaterialDef[]).map((m) => ({
      ...m,
      id: materialIds.get(m.id)!,
      ...(m.pbr && { pbr: { ...m.pbr, map: ref(m.pbr.map), normalMap: ref(m.pbr.normalMap), roughnessMap: ref(m.pbr.roughnessMap) } }),
    })),
    textures: Object.fromEntries(Object.entries(file.textures ?? {}).map(([id, url]) => [assetIds.get(id)!, url])),
  };
}
