import { useEffect, useRef } from 'react';
import { reconcileRooms } from '../geometry/reconcileRooms';
import { detectRooms } from '../geometry/rooms';
import { getFloor, useProjectStore } from '../state/projectStore';
import type { Id, Wall } from '../types/model';

const DEBOUNCE_MS = 180;

/** Re-detects the rooms of every floor whose walls changed (debounced, no history). */
export function useAutoRooms(): void {
  const floors = useProjectStore((s) => s.doc.building.floors);
  const seen = useRef(new Map<Id, Wall[]>());

  useEffect(() => {
    const changed = floors.filter((f) => seen.current.get(f.id) !== f.walls).map((f) => f.id);
    if (!changed.length) return;
    const t = setTimeout(() => {
      const st = useProjectStore.getState();
      for (const id of changed) {
        const floor = getFloor(st.doc, id);
        if (!floor) continue;
        seen.current.set(id, floor.walls);
        st.setAutoRooms(id, reconcileRooms(floor.rooms, detectRooms(floor.walls)));
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [floors]);
}
