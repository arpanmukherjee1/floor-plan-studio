// Actions on the selected furniture, shared by keyboard shortcuts, the 3D selection bar and the panels.
import { carried, ridersOf } from '../../catalog/placement';
import { isStairs } from '../../geometry/stairwell';
import { SLAB_THICKNESS } from '../../lib/factory';
import { editServices } from '../../services/edit';
import { useEditStore } from '../../render3d/edit/editStore';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { Floor, Id, ItemSource, PlacedItem, Transform } from '../../types/model';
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

/** Give items new transforms in one undo step. Things standing on them come along. */
export function moveItems(floor: Floor, moves: { item: PlacedItem; to: Transform }[]) {
  const ps = useProjectStore.getState();
  const moving = new Set(moves.map((m) => m.item.id));
  ps.beginHistoryGroup();
  for (const { item, to } of moves) {
    for (const rider of ridersOf(item, floor.items, ps.doc.customObjects))
      if (!moving.has(rider.id)) ps.updateItem(floor.id, rider.id, { transform: carried(rider.transform, item.transform, to) });
    ps.updateItem(floor.id, item.id, { transform: to });
  }
  ps.endHistoryGroup();
}

/** Put a new item on a floor and return its id. */
export function addItemTo(floor: Floor, source: ItemSource, transform: Transform): Id {
  // stairs come as tall as this storey needs
  const params = isStairs({ source }) ? { rise: floor.height + SLAB_THICKNESS } : undefined;
  return useProjectStore.getState().addItem(floor.id, { source, transform, ...(params && { params }) });
}

/** Change the transform of every selected, unlocked item in one undo step. */
function transformSelection(change: (t: Transform) => Transform) {
  const floor = activeFloor();
  if (floor) moveItems(floor, selectedItems().filter((i) => !i.locked).map((item) => ({ item, to: change(item.transform) })));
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
  ps.beginHistoryGroup();
  if (site.length) ps.removeSiteEntities(site);
  const points = selection.filter((r) => r.type === 'servicePoint');
  // the other routes of the circuit are laid anew around the gap
  if (points.length) editServices(floor.id, points.map((r) => ({ do: 'delete', id: r.id })));
  const rest = selection.filter((r) => r.type !== 'servicePoint' && !site.includes(r.id));
  if (rest.length) ps.deleteEntities(floor.id, rest);
  ps.endHistoryGroup();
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
