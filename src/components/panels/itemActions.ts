// Actions on the selected furniture, shared by keyboard shortcuts, the 3D selection bar and the panels.
import { useEditStore } from '../../render3d/edit/editStore';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { Id, ItemSource, PlacedItem } from '../../types/model';
import { openFromRoom } from '../../objects/state/openFromRoom';
import { usePanelStore } from './panelStore';

const activeFloor = () => getFloor(useProjectStore.getState().doc, useViewStore.getState().activeFloorId);

export function selectedItems(): PlacedItem[] {
  const ids = new Set(useSelectionStore.getState().selection.filter((r) => r.type === 'item').map((r) => r.id));
  return activeFloor()?.items.filter((i) => ids.has(i.id)) ?? [];
}

const selectItems = (ids: Id[]) => useSelectionStore.getState().select(ids.map((id) => ({ type: 'item', id })));

export function copySelection() {
  const items = selectedItems();
  if (items.length) useSelectionStore.getState().setClipboard(structuredClone(items));
}

export function pasteClipboard() {
  const floor = activeFloor();
  const clip = useSelectionStore.getState().clipboard;
  if (!floor || !clip.length) return;
  const ps = useProjectStore.getState();
  ps.beginHistoryGroup();
  const ids = clip.map((src) => {
    const { id: _old, ...rest } = structuredClone(src);
    rest.transform.position.x += 0.5;
    rest.transform.position.z += 0.5;
    return ps.addItem(floor.id, rest);
  });
  ps.endHistoryGroup();
  selectItems(ids);
}

export function duplicateSelection() {
  const floor = activeFloor();
  const items = selectedItems();
  if (floor && items.length) selectItems(useProjectStore.getState().duplicateItems(floor.id, items.map((i) => i.id)));
}

/** Change the transform of every selected, unlocked item in one undo step. */
function transformSelection(change: (t: PlacedItem['transform']) => PlacedItem['transform']) {
  const floor = activeFloor();
  if (!floor) return;
  const ps = useProjectStore.getState();
  ps.beginHistoryGroup();
  for (const it of selectedItems()) if (!it.locked) ps.updateItem(floor.id, it.id, { transform: change(it.transform) });
  ps.endHistoryGroup();
}

export const rotateSelection = (degrees: number) =>
  transformSelection((t) => ({ ...t, rotationY: t.rotationY + (degrees * Math.PI) / 180 }));

export const nudgeSelection = (dx: number, dz: number) =>
  transformSelection((t) => ({ ...t, position: { ...t.position, x: t.position.x + dx, z: t.position.z + dz } }));

export function deleteSelection() {
  const floor = activeFloor();
  const { selection, clearSelection } = useSelectionStore.getState();
  if (!floor || !selection.length) return;
  const ps = useProjectStore.getState();
  const site = selection.filter((r) => r.type === 'zone' || r.type === 'fence').map((r) => r.id);
  if (site.length) ps.removeSiteEntities(site);
  if (site.length < selection.length) ps.deleteEntities(floor.id, selection);
  clearSelection();
}

/** Ask the catalog for a replacement; the next card clicked takes this item's place. */
export function startReplacing(itemId: Id) {
  useEditStore.getState().setReplacing(itemId);
  usePanelStore.getState().openTab('catalog');
}

/** Swap what an item is, keeping its place and rotation. Sizes and finishes belong to the old model, so they reset. */
export function replaceItem(itemId: Id, source: ItemSource) {
  const floor = activeFloor();
  if (floor) useProjectStore.getState().updateItem(floor.id, itemId, { source, params: undefined, materialOverrides: undefined, name: undefined });
  useEditStore.getState().setReplacing(null);
  selectItems([itemId]);
  usePanelStore.getState().openTab('properties');
}

/** Pick something up for placing: a catalog item, an uploaded model or a custom object. */
export function startPlacingSource(source: ItemSource) {
  useEditStore.getState().setPlacingRotation(0);
  useSelectionStore.getState().startPlacing({
    catalogId: source.kind === 'catalog' ? source.catalogItemId : undefined,
    assetId: source.kind === 'uploaded' ? source.assetId : undefined,
    customId: source.kind === 'custom' ? source.customObjectId : undefined,
  });
}

/** Open a placed custom object in the Object Studio; saving it there comes back to this view. */
export function editCustomObject(item: PlacedItem) {
  if (item.source.kind === 'custom') openFromRoom(item.source.customObjectId);
}
