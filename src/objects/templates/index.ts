import type { CatalogMount, CustomObject, MaterialDef } from '../../types/model';
import { newId } from '../../lib/id';
import { chair, sofa } from './seating';
import { cabinet, shelf, table } from './tables';
import { TEMPLATE_MATERIALS, lamp, planter, vase } from './decor';
import type { CustomPart } from '../../types/model';

/** Starting points for new objects. Add one here and it shows up in the library. */

export interface ObjectTemplate {
  id: string;
  name: string;
  mount: CatalogMount;
  build: () => CustomPart[];
}

export const TEMPLATES: ObjectTemplate[] = [
  { id: 'chair', name: 'Dining chair', mount: 'floor', build: chair },
  { id: 'table', name: 'Dining table', mount: 'floor', build: table },
  { id: 'sofa', name: 'Sofa', mount: 'floor', build: sofa },
  { id: 'lamp', name: 'Table lamp', mount: 'surface', build: lamp },
  { id: 'vase', name: 'Vase', mount: 'surface', build: vase },
  { id: 'shelf', name: 'Bookcase', mount: 'floor', build: shelf },
  { id: 'planter', name: 'Planter', mount: 'floor', build: planter },
  { id: 'cabinet', name: 'Sideboard', mount: 'floor', build: cabinet },
];

/** A fresh object from a template, plus the materials it uses that aren't in the built-in palette. */
export function objectFromTemplate(t: ObjectTemplate): { object: CustomObject; materials: MaterialDef[] } {
  const parts = t.build().map((p) => ({ ...p, id: newId() }));
  const used = new Set(parts.map((p) => p.materialId));
  return { object: { id: newId(), name: t.name, mount: t.mount, parts }, materials: TEMPLATE_MATERIALS.filter((m) => used.has(m.id)) };
}
