import type { CatalogMount, CustomObject, MaterialDef } from '../../types/model';
import { newId } from '../../lib/id';
import { chair, lounge, sofa } from './seating';
import { cabinet, shelf, sideTable, table, wallShelf } from './tables';
import { TEMPLATE_MATERIALS, lamp, pendant, planter, vase } from './decor';
import type { CustomPart } from '../../types/model';

/** Starting points for new objects. Add one here and it shows up in the library. */

export interface ObjectTemplate {
  id: string;
  name: string;
  mount: CatalogMount;
  build: () => CustomPart[];
}

export const TEMPLATES: ObjectTemplate[] = [
  { id: 'lounge', name: 'Lounge chair', mount: 'floor', build: lounge },
  { id: 'chair', name: 'Dining chair', mount: 'floor', build: chair },
  { id: 'table', name: 'Dining table', mount: 'floor', build: table },
  { id: 'sofa', name: 'Sofa', mount: 'floor', build: sofa },
  { id: 'side-table', name: 'Side table', mount: 'floor', build: sideTable },
  { id: 'pendant', name: 'Pendant lamp', mount: 'ceiling', build: pendant },
  { id: 'lamp', name: 'Table lamp', mount: 'surface', build: lamp },
  { id: 'vase', name: 'Vase', mount: 'surface', build: vase },
  { id: 'shelf', name: 'Bookcase', mount: 'floor', build: shelf },
  { id: 'wall-shelf', name: 'Wall shelf', mount: 'wall', build: wallShelf },
  { id: 'planter', name: 'Planter', mount: 'floor', build: planter },
  { id: 'cabinet', name: 'Sideboard', mount: 'floor', build: cabinet },
];

/** A fresh object from a template, plus the materials it uses that aren't in the built-in palette. */
export function objectFromTemplate(t: ObjectTemplate): { object: CustomObject; materials: MaterialDef[] } {
  const parts = t.build().map((p) => ({ ...p, id: newId() }));
  const used = new Set(parts.map((p) => p.materialId));
  return { object: { id: newId(), name: t.name, mount: t.mount, parts }, materials: TEMPLATE_MATERIALS.filter((m) => used.has(m.id)) };
}
