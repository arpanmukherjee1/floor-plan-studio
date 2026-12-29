import { create } from 'zustand';
import { area, orient, simplify } from './geometry/polygon';
import { dist, round2 } from '../geometry/vec';
import { useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import type { FenceRun, SiteZoneKind, Vec2 } from '../types/model';
import { FENCE_DEFAULTS, ZONE_DEFAULTS } from './constants';
import { buildPreset, type PresetId } from './presets';

/** Drawing zones and fences, and the actions behind the panel's buttons. Draft points live in selectionStore. */

interface SiteToolStore {
  zoneKind: SiteZoneKind;
  fenceStyle: FenceRun['style'];
}

export const useSiteTool = create<SiteToolStore>()(() => ({ zoneKind: 'patio', fenceStyle: 'slat' }));

export function startZone(kind: SiteZoneKind): void {
  useSiteTool.setState({ zoneKind: kind });
  useSelectionStore.getState().setDraftWall(null);
  useSelectionStore.getState().setTool('zone');
}

export function startFence(style: FenceRun['style']): void {
  useSiteTool.setState({ fenceStyle: style });
  useSelectionStore.getState().setDraftWall(null);
  useSelectionStore.getState().setTool('fence');
}

/** Canvas click with the zone or fence tool. Clicking the first point again closes the shape. */
export function addDraftPoint(tool: 'zone' | 'fence', at: Vec2): void {
  const p = { x: round2(at.x), y: round2(at.y) }; // angle snapping leaves float noise
  const sel = useSelectionStore.getState();
  const draft = sel.draftWall ?? [];
  const last = draft.at(-1);
  if (last && dist(last, p) < 1e-3) return;
  if (draft.length >= 3 && dist(p, draft[0]) < 0.25) return finishDraft(tool, true);
  sel.setDraftWall([...draft, p]);
}

/** Double click or closing click: turn the draft into a zone or fence and select it. */
export function finishDraft(tool: 'zone' | 'fence', closed = false): void {
  const sel = useSelectionStore.getState();
  const points = sel.draftWall ?? [];
  const project = useProjectStore.getState();
  sel.setDraftWall(null);
  if (tool === 'zone') {
    const kind = useSiteTool.getState().zoneKind;
    const boundary = orient(simplify(points));
    if (boundary.length < 3 || area(boundary) < 0.05) return;
    const { name, height, materialId } = ZONE_DEFAULTS[kind];
    const id = project.addZone({ kind, name, height, materialId, boundary });
    sel.setTool('select');
    sel.select([{ type: 'zone', id }]);
  } else {
    if (points.length < 2) return;
    const style = useSiteTool.getState().fenceStyle;
    const { height, materialId } = FENCE_DEFAULTS[style];
    const id = project.addFence({ style, height, materialId, points: closed ? [...points, points[0]] : points });
    sel.setTool('select');
    sel.select([{ type: 'fence', id }]);
  }
}

/** Replace zones, fences, roof and facade with a preset. One undo step. */
export function applyPreset(id: PresetId): void {
  const project = useProjectStore.getState();
  useSelectionStore.getState().clearSelection();
  project.beginHistoryGroup();
  layOutPreset(id);
  project.endHistoryGroup();
}

/** The same as part of a larger step; history groups do not nest. */
export function layOutPreset(id: PresetId): void {
  const project = useProjectStore.getState();
  const { building, site } = project.doc;
  const layout = buildPreset(id, building);
  project.removeSiteEntities([...site.zones, ...site.fences].map((x) => x.id));
  project.updateSite(layout.site);
  layout.zones.forEach((z) => project.addZone(z));
  layout.fences.forEach((f) => project.addFence(f));
}
