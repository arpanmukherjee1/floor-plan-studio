import { pruned, shifted, withGroupName, withPartIds } from '../../animation/objects/targets';
import type { CustomObject, CustomPart, Id, MaterialDef, ObjectAnimation, Vec3 } from '../../types/model';
import { newId } from '../../lib/id';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { cageOf, withCage, type EditCage } from '../geometry/cage';
import { mergeCages } from '../geometry/cageShapes';
import { hardEdges, pipingCages } from '../geometry/piping';
import { toMesh } from '../geometry/toMesh';
import { copyMaterial, isBuiltin, lookup } from '../materials/materialActions';
import { centreFootprint, copyPart, dropToFloor, nameCopies, partsWidth, shift, withGroups } from '../model/partOps';
import { objectFromTemplate, type ObjectTemplate } from '../templates';
import { useStudioStore } from './studioStore';

/** Every change the studio makes to the document. All go through projectStore, so all can be undone. */

const project = () => useProjectStore.getState();
/** m; a 9 mm cord, as upholsterers use. */
const PIPING_RADIUS = 0.0045;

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
  if (project().grouping) return fn(); // a slider drag is one step already
  project().beginHistoryGroup();
  try {
    fn();
  } finally {
    project().endHistoryGroup();
  }
}

export function editParts(fn: (parts: CustomPart[]) => CustomPart[]): void {
  const o = currentObject();
  if (o) project().upsertCustomObject(pruned({ ...o, parts: fn(o.parts) }));
}

/** Give the open object its movements; without any it stands still. */
export function setAnimation(animation: ObjectAnimation | undefined): void {
  const o = currentObject();
  if (o) project().upsertCustomObject({ ...o, animation: animation?.tracks.length ? animation : undefined });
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

/** Add batches of copies, named and grouped so they don't mix with what is there. */
export const addCopies = (batches: CustomPart[][]) => addParts(nameCopies(batches, currentObject()?.parts ?? []));

/** Copies land beside the original, where they can be seen and grabbed. */
export function duplicateSelected(): void {
  const parts = selectedParts();
  if (parts.length) addCopies([parts.map((p) => shift(copyPart(p), { x: partsWidth(parts) + 0.02 }))]);
}

/** Select parts together with the groups they belong to. */
export const selectGrouped = (ids: Id[], additive = false) => studio().select(withGroups(currentObject()?.parts ?? [], ids), additive);

export function groupSelected(): void {
  const parts = selectedParts();
  if (parts.length < 2) return;
  const taken = new Set(currentObject()!.parts.flatMap((p) => p.group ?? []));
  let n = 1;
  while (taken.has(`Group ${n}`)) n++;
  editSelected((all) => all.map((p) => ({ ...p, group: `Group ${n}` })));
}

export const ungroupSelected = () => editSelected((all) => all.map((p) => ({ ...p, group: undefined })));

export function renameGroup(from: string, to: string): void {
  const o = currentObject();
  if (o) project().upsertCustomObject({ ...o, parts: o.parts.map((p) => (p.group === from ? { ...p, group: to } : p)), animation: withGroupName(o.animation, from, to) });
}

/** Arrow keys: move by steps along x, y, z. */
export const nudgeSelected = (d: Partial<Vec3>) => studio().selected.length && editSelected((all) => all.map((p) => shift(p, d)));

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

/** Cords along edges of a part (all hard edges by default), grouped with it. */
export function addPiping(source: CustomPart, edges?: string[]): void {
  const part = toMesh(source);
  const cage = cageOf(part);
  const cords = pipingCages(cage, edges ?? hardEdges(cage), part.subdivision, PIPING_RADIUS);
  if (!cords.length) return;
  const group = source.group ?? source.name;
  const base: CustomPart = { ...part, id: newId(), name: `${source.name} piping`, group, subdivision: 0, wrinkle: undefined, texture: undefined };
  const cord = withCage(base, { creases: new Set(), ...mergeCages(cords) });
  editParts((parts) => [...parts.map((p) => (p.id === source.id ? { ...p, group } : p)), cord]);
}

/** Make parts shine (`glow` in 0..6) or switch them off. Each finish gets a copy, so other parts keep theirs. */
export function setGlow(parts: CustomPart[], glow: { color: string; strength: number } | null): void {
  asOneStep(() => {
    const swap = new Map([...new Set(parts.map((p) => p.materialId))].map((id) => {
      const m = lookup(id);
      const pbr = { roughness: 0.6, metalness: 0, baseColor: m?.flatColor ?? '#ffffff', ...m?.pbr, emissive: glow?.color, emissiveIntensity: glow?.strength ?? 0 };
      if (m && !isBuiltin(id) && m.pbr?.emissiveIntensity !== undefined) {
        project().updateMaterial(id, { pbr });
        return [id, id];
      }
      return [id, copyMaterial(id, { name: `${m?.name ?? 'Finish'} (lit)`, pbr })];
    }));
    const ids = new Set(parts.map((p) => p.id));
    editParts((all) => all.map((p) => (ids.has(p.id) ? { ...p, materialId: swap.get(p.materialId)! } : p)));
  });
}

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
  const parts = o.parts.map(copyPart);
  const ids = new Map(o.parts.map((p, i) => [p.id, parts[i].id]));
  project().upsertCustomObject({ ...o, id: newId(), name: `${o.name} copy`, parts, animation: withPartIds(o.animation, ids) });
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
    const parts = centreFootprint(dropToFloor(o.parts));
    const moved = parts.some((p, i) => Math.hypot(p.position.x - o.parts[i].position.x, p.position.y - o.parts[i].position.y, p.position.z - o.parts[i].position.z) > 1e-3);
    if (moved) {
      const [from, to] = [o.parts[0].position, parts[0].position];
      project().upsertCustomObject({ ...o, parts, animation: shifted(o.animation, { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }) });
    }
    await refreshThumbnail(o.id);
  }
  return o.id;
}

/** Back to the library, or to the room when the object was opened from a placed one. */
export async function saveAndClose(): Promise<void> {
  await finish();
  const { returnTo } = studio();
  studio().open(null);
  if (returnTo) useViewStore.getState().setMode(returnTo);
}

/** Save, switch to the plan and hang the object on the cursor. */
export async function placeInPlan(id?: Id): Promise<void> {
  const customId = id ?? (await finish());
  if (!customId) return;
  useViewStore.getState().setMode('design');
  useSelectionStore.getState().startPlacing({ customId });
}
