import { clearFloor, finishRooms, writeDraft } from '../scan/review/writeDraft';
import type { PlanDraft } from '../scan/types';
import { layOutPreset } from '../site/siteTools';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import type { Floor, Id, Vec2 } from '../types/model';
import { furnishRooms } from './furnishRooms';
import { nameIn, type Sheet } from './sheet';

/** Writes the checked sheets into the project as one undo step: the first one here or on a new storey, the others above it. */

export interface CreateOptions {
  target: 'replace' | 'new';
  /** Main furniture for rooms with a known name. */
  furnish: boolean;
  /** Lamps, curtains, rugs. */
  complete: boolean;
  /** A garden, a facade and a roof around the building. */
  outdoors: boolean;
}

export function createStoreys(sheets: Pick<Sheet, 'draft' | 'names' | 'title' | 'titled'>[], options: CreateOptions): Id[] {
  const store = useProjectStore.getState();
  store.beginHistoryGroup();
  try {
    const current = getFloor(store.doc, useViewStore.getState().activeFloorId)!;
    // storeys stand on one another: same top left corner as what is there
    const others = store.doc.building.floors.filter((f) => f.walls.length);
    const corner = cornerOf((current.walls.length ? current : others[0])?.walls) ?? { x: 0, y: 0 };
    const ids = sheets.map((sheet, i) => {
      const s = useProjectStore.getState();
      const here = i === 0 && options.target === 'replace';
      const floorId = here ? current.id : s.addFloor();
      if (here) clearFloor(current);
      if (sheet.titled) s.renameFloor(floorId, sheet.title);
      const own = cornerOf(sheet.draft.walls.filter((w) => w.include)) ?? { x: 0, y: 0 };
      const by = { x: corner.x - own.x, y: corner.y - own.y };
      const names = sheet.names.map((n) => ({ ...n, at: { x: n.at.x + by.x, y: n.at.y + by.y } }));
      writeDraft(floorId, shift(sheet.draft, by), (outline) => nameIn(names, outline));
      if (options.furnish) {
        const floor = getFloor(useProjectStore.getState().doc, floorId)!;
        for (const item of furnishRooms(floor, floor.rooms)) useProjectStore.getState().addItem(floorId, item);
      }
      if (options.complete) finishRooms(floorId);
      return floorId;
    });
    if (options.outdoors) layOutPreset('modern');
    useSelectionStore.getState().clearSelection();
    useViewStore.getState().setActiveFloor(ids[0]);
    return ids;
  } finally {
    useProjectStore.getState().endHistoryGroup();
  }
}

function cornerOf(walls: Pick<Floor['walls'][number], 'start' | 'end'>[] | undefined): Vec2 | null {
  const points = walls?.flatMap((w) => [w.start, w.end]) ?? [];
  return points.length ? { x: Math.min(...points.map((p) => p.x)), y: Math.min(...points.map((p) => p.y)) } : null;
}

export function shift(draft: PlanDraft, by: Vec2): PlanDraft {
  const move = (p: Vec2) => ({ x: Math.round((p.x + by.x) * 1e4) / 1e4, y: Math.round((p.y + by.y) * 1e4) / 1e4 });
  return {
    ...draft,
    walls: draft.walls.map((w) => ({ ...w, start: move(w.start), end: move(w.end) })),
    items: draft.items.map((i) => ({ ...i, center: move(i.center) })),
    roomFloors: draft.roomFloors.map((r) => ({ ...r, at: move(r.at) })),
  };
}
