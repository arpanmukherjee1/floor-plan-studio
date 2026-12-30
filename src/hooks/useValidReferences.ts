import { useEffect } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';

/** Undo and delete can take away the storey on screen or the thing that is selected: step back from both. */
export function useValidReferences(): void {
  const doc = useProjectStore((s) => s.doc);
  useEffect(() => {
    const { floors } = doc.building;
    const view = useViewStore.getState();
    if (view.activeFloorId && !floors.some((f) => f.id === view.activeFloorId)) view.setActiveFloor(floors[floors.length - 1].id);

    const { selection, select } = useSelectionStore.getState();
    if (!selection.length) return;
    const ids = new Set([doc.site.zones, doc.site.fences, ...floors.flatMap((f) => [f.walls, f.rooms, f.openings, f.items, f.notes])].flatMap((list) => list.map((x) => x.id)));
    for (const m of [...floors.flatMap((f) => f.structure ?? []), ...(doc.site.markings ?? [])]) ids.add(m.id);
    const left = selection.filter((r) => ids.has(r.id));
    if (left.length < selection.length) select(left);
  }, [doc]);
}
