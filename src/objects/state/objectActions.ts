import type { CustomObject, CustomPart, Id, MaterialDef } from '../../types/model';
import { newId } from '../../lib/id';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { EditCage } from '../geometry/cage';
import { withCage } from '../geometry/cage';
import { centreFootprint, copyPart, dropToFloor } from '../model/partOps';
import { objectFromTemplate, type ObjectTemplate } from '../templates';
import { useStudioStore } from './studioStore';

/** Every change the studio makes to the document. All go through projectStore, so all can be undone. */

const project = () => useProjectStore.getState();
const studio = () => useStudioStore.getState();

export function currentObject(): CustomObject | undefined {
  const id = studio().objectId;
  return project().doc.customObjects.find((o) => o.id === id);
}

export function useCurrentObject(): CustomObject | undefined {
  const id = useStudioStore((s) => s.objectId);
  return useProjectStore((s) => s.doc.customObjects.find((o) => o.id === id));
}

/** Run several edits as one undo step. */
export function asOneStep(fn: () => void): void {
  project().beginHistoryGroup();
  try {
    fn();
  } finally {
    project().endHistoryGroup();
  }
}

export function editParts(fn: (parts: CustomPart[]) => CustomPart[]): void {
  const o = currentObject();
  if (o) project().upsertCustomObject({ ...o, parts: fn(o.parts) });
}

export const patchPart = (id: Id, patch: Partial<CustomPart>) =>
  editParts((parts) => parts.map((p) => (p.id === id ? { ...p, ...patch } : p)));

export const selectedParts = (): CustomPart[] => currentObject()?.parts.filter((p) => studio().selected.includes(p.id)) ?? [];

/** Replace the selected parts by `fn(selected)`, matched by id. */
export function editSelected(fn: (parts: CustomPart[]) => CustomPart[]): void {
  const next = new Map(fn(selectedParts()).map((p) => [p.id, p]));
  editParts((parts) => parts.map((p) => next.get(p.id) ?? p));
}

export function addParts(parts: CustomPart[]): void {
  if (!parts.length) return;
  editParts((all) => [...all, ...parts]);
  studio().select(parts.map((p) => p.id));
}

export const duplicateSelected = () => addParts(selectedParts().map((p) => copyPart(p, ' copy')));

export function deleteSelected(): void {
  const ids = new Set(studio().selected);
  if (!ids.size) return;
  editParts((parts) => parts.filter((p) => !ids.has(p.id)));
  studio().select([]);
}

/** Move a part to the place of another in the list. */
export function reorderPart(id: Id, before: Id): void {
  if (id === before) return;
  editParts((parts) => {
    const moving = parts.find((p) => p.id === id);
    if (!moving) return parts;
    const to = parts.findIndex((p) => p.id === before);
    const rest = parts.filter((p) => p !== moving);
    rest.splice(to, 0, moving);
    return rest;
  });
}

/** Store an edited cage; `part` is the version the cage was taken from. */
export const saveCage = (part: CustomPart, cage: EditCage) => patchPart(part.id, withCage(part, cage));

// --- objects ---------------------------------------------------------------------------------------

export function createObject(object: CustomObject, materials: MaterialDef[] = []): void {
  asOneStep(() => {
    const known = new Set(project().doc.materials.map((m) => m.id));
    for (const m of materials) if (!known.has(m.id)) project().addMaterial(m);
    project().upsertCustomObject(object);
  });
  studio().open(object.id);
}

export function createFromTemplate(t: ObjectTemplate): void {
  const { object, materials } = objectFromTemplate(t);
  createObject(object, materials);
}

export const createBlank = () => createObject({ id: newId(), name: 'New object', mount: 'floor', parts: [] });

export function duplicateObject(o: CustomObject): void {
  project().upsertCustomObject({ ...o, id: newId(), name: `${o.name} copy`, parts: o.parts.map((p) => copyPart(p)) });
}

/**
 * Refresh the library picture. Derived data, so like auto-detected rooms it doesn't become an undo step.
 */
export async function refreshThumbnail(id: Id): Promise<void> {
  const { objectThumbnail } = await import('../preview/previews');
  const o = project().doc.customObjects.find((x) => x.id === id);
  if (!o?.parts.length) return;
  const thumbnail = await objectThumbnail(o, project().doc.materials);
  useProjectStore.setState((s) => ({
    doc: { ...s.doc, customObjects: s.doc.customObjects.map((x) => (x.id === id ? { ...x, thumbnail } : x)) },
  }));
}

/** Tidy the object (on the floor, centred) and store its thumbnail. */
async function finish(): Promise<Id | undefined> {
  const o = currentObject();
  if (!o) return undefined;
  if (o.parts.length) {
    const parts = o.mount === 'ceiling' || o.mount === 'wall' ? centreFootprint(o.parts) : centreFootprint(dropToFloor(o.parts));
    const moved = parts.some((p, i) => Math.hypot(p.position.x - o.parts[i].position.x, p.position.y - o.parts[i].position.y, p.position.z - o.parts[i].position.z) > 1e-3);
    if (moved) project().upsertCustomObject({ ...o, parts });
    await refreshThumbnail(o.id);
  }
  return o.id;
}

export async function saveAndClose(): Promise<void> {
  await finish();
  studio().open(null);
}

/** Save, switch to the plan and hang the object on the cursor. */
export async function placeInPlan(id?: Id): Promise<void> {
  const customId = id ?? (await finish());
  if (!customId) return;
  useViewStore.getState().setMode('design');
  useSelectionStore.getState().startPlacing({ customId });
}
