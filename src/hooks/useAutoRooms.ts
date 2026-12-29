import { useEffect, useRef } from 'react';
import { DEFAULT_CEILING_MATERIAL_ID, DEFAULT_FLOOR_MATERIAL_ID } from '../catalog/materials';
import { detectRooms, polygonCentroid, type DetectedRoom } from '../geometry/rooms';
import { dist2 } from '../geometry/vec';
import { newId } from '../lib/id';
import { getFloor, useProjectStore } from '../state/projectStore';
import type { Id, Room, Wall } from '../types/model';

const DEBOUNCE_MS = 180;
const MATCH_TOL2 = 0.6 * 0.6; // carry over a room's name/material if its centroid barely moved

/** Match newly detected faces to existing auto rooms (by centroid) to preserve names/materials. */
function reconcile(existing: Room[], detected: DetectedRoom[]): Room[] {
  const auto = existing.filter((r) => r.auto);
  const used = new Set<number>();
  let counter = existing.length;
  return detected.map((d) => {
    let best = -1;
    let bestD = Infinity;
    auto.forEach((r, idx) => {
      if (used.has(idx)) return;
      const dd = dist2(polygonCentroid(r.boundary), d.centroid);
      if (dd < bestD) {
        bestD = dd;
        best = idx;
      }
    });
    if (best >= 0 && bestD < MATCH_TOL2) {
      used.add(best);
      return { ...auto[best], boundary: d.boundary, areaSqm: d.areaSqm, auto: true };
    }
    counter += 1;
    return {
      id: newId(),
      name: `Room ${counter}`,
      boundary: d.boundary,
      areaSqm: d.areaSqm,
      floorMaterialId: DEFAULT_FLOOR_MATERIAL_ID,
      ceilingMaterialId: DEFAULT_CEILING_MATERIAL_ID,
      auto: true,
    };
  });
}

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
        st.setAutoRooms(id, reconcile(floor.rooms, detectRooms(floor.walls)));
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [floors]);
}
