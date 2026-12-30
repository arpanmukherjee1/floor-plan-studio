import { newId } from '../../lib/id';
import { getRepository } from '../../persistence/repo';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { Id } from '../../types/model';
import { writeScanFile } from '../files/writeScanFile';
import type { ScanReview } from '../scanStore';
import type { RoomScan } from '../types';
import { layOutPreset } from '../../site/siteTools';
import { clearFloor, finishRooms, writeDraft } from './writeDraft';

/** Writes a reviewed scan into the project as one undo step, with the mesh kept as Floor.scan. */

export const SCAN_MIME = 'model/x-fpscan';
export type PlanTarget = 'replace' | 'new';

export interface PlanExtras {
  /** Lamps, curtains, rugs and such, which a scan does not contain. */
  complete: boolean;
  /** A garden, a facade and a roof around the building. */
  outdoors: boolean;
}

export async function createPlan({ scan, file, draft }: ScanReview, target: PlanTarget, extras: PlanExtras): Promise<Id> {
  const assetId = newId();
  const blob = draft.placement.scale === 1 ? file : await writeScanFile(scaleScan(scan, draft.placement.scale));
  await getRepository().putAssetBlob(assetId, blob);

  const store = useProjectStore.getState();
  store.beginHistoryGroup();
  try {
    const current = getFloor(store.doc, useViewStore.getState().activeFloorId)!;
    const floorId = target === 'new' ? store.addFloor() : current.id;
    if (target === 'replace') clearFloor(current);
    store.addUploadedAsset({ id: assetId, name: scan.name, mime: SCAN_MIME, byteSize: blob.size, addedAt: new Date().toISOString() });
    writeDraft(floorId, draft);
    if (extras.complete) finishRooms(floorId);
    if (extras.outdoors) layOutPreset('modern');
    const { offset, rotation } = draft.placement;
    store.setFloorScan(floorId, { assetId, offset, rotationY: rotation, visible: false, opacity: 0.6 });
    if (scan.north) store.updateSite({ northDeg: northOnPlan(scan.north, rotation) });
    useSelectionStore.getState().clearSelection();
    useViewStore.getState().setActiveFloor(floorId);
    return floorId;
  } finally {
    useProjectStore.getState().endHistoryGroup();
  }
}

/** Clockwise from plan -Y, as Site.northDeg. */
export function northOnPlan([x, z]: [number, number], rotation: number): number {
  const px = x * Math.cos(rotation) - z * Math.sin(rotation);
  const py = x * Math.sin(rotation) + z * Math.cos(rotation);
  return Math.round(((Math.atan2(px, -py) * 180) / Math.PI + 360) % 360);
}

export function scaleScan(scan: RoomScan, k: number): RoomScan {
  return {
    ...scan,
    mesh: { ...scan.mesh, positions: scan.mesh.positions.map((v) => v * k) },
    sightLines: scan.sightLines?.map((v) => v * k),
    path: scan.path.map(([x, z]) => [x * k, z * k]),
    markers: scan.markers.map((m) => ({ ...m, position: [m.position[0] * k, m.position[1] * k, m.position[2] * k] })),
  };
}

