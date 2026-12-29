import { useEffect } from 'react';
import { DEFAULT_CEILING_MATERIAL_ID, DEFAULT_FLOOR_MATERIAL_ID } from '../catalog/materials';
import { detectRooms, polygonCentroid, type DetectedRoom } from '../geometry/rooms';
import { dist2 } from '../geometry/vec';
import { newId } from '../lib/id';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import type { Room } from '../types/model';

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

/** Continuously re-detects rooms on the active floor as its walls change (debounced, no history). */
export function useAutoRooms(): void {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const walls = useProjectStore((s) => getFloor(s.doc, activeFloorId)?.walls);

  useEffect(() => {
    if (!activeFloorId) return;
    const t = setTimeout(() => {
      const st = useProjectStore.getState();
      const floor = getFloor(st.doc, activeFloorId);
      if (!floor) return;
      const detected = detectRooms(floor.walls);
      st.setAutoRooms(activeFloorId, reconcile(floor.rooms, detected));
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [activeFloorId, walls]);
}
