import { Group, Line, Path, Rect } from 'react-konva';
import { getCatalogItem } from '../catalog/registry';
import { clampOffset, DEFAULT_DIMS, nearestWall, openingCenter } from '../geometry/openings';
import { wallAngle, wallLength } from '../geometry/walls';
import { useEditStore } from '../render3d/edit/editStore';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import type { Vec2 } from '../types/model';
import { useCanvasColors } from './colors';
import { itemFootprint } from './itemFootprint';
import { usePlacingSource } from '../state/placingSource';
import { landing } from './planPlacement';
import { itemSymbol } from './symbols/itemSymbol';

/** Shows the furniture, door or window in hand where a click would put it. */
export function PlacementPreview2D({ cursor, free }: { cursor: Vec2; free: boolean }) {
  const doc = useProjectStore((s) => s.doc);
  const floor = getFloor(doc, useViewStore((s) => s.activeFloorId));
  const zoom = useViewStore((s) => s.twoD.zoom);
  const tool = useSelectionStore((s) => s.tool);
  const turn = useEditStore((s) => s.placingRotation);
  const source = usePlacingSource();
  const colors = useCanvasColors();
  if (!floor) return null;
  const px = 1 / zoom;

  if (source) {
    const transform = landing(source, cursor, turn, floor, doc, free);
    const { w, d } = itemFootprint({ id: '', source, transform }, doc);
    const def = source.kind === 'catalog' ? getCatalogItem(source.catalogItemId) : undefined;
    return (
      <Group x={transform.position.x} y={transform.position.z} rotation={(transform.rotationY * 180) / Math.PI} opacity={0.85} listening={false}>
        <Rect x={-w / 2} y={-d / 2} width={w} height={d} fill={colors.marqueeFill} stroke={colors.draft} strokeWidth={1.5 * px} />
        {itemSymbol(def, w, d).map((m, i) => (
          <Path key={i} data={m.d} stroke={colors.draft} strokeWidth={px} />
        ))}
      </Group>
    );
  }
  if (tool !== 'door' && tool !== 'window') return null;
  const hit = nearestWall(cursor, floor.walls);
  if (!hit) return null;
  const { width } = DEFAULT_DIMS[tool];
  const length = wallLength(hit.wall);
  const offset = clampOffset(hit.offset, width, length);
  const c = openingCenter(hit.wall, offset);
  const t = hit.wall.thickness;
  return (
    <Group x={c.x} y={c.y} rotation={(wallAngle(hit.wall) * 180) / Math.PI} listening={false}>
      <Rect x={-width / 2} y={-t / 2} width={width} height={t} fill={colors.bg} stroke={colors.draft} strokeWidth={2 * px} />
      {tool === 'window' && <Line points={[-width / 2, 0, width / 2, 0]} stroke={colors.draft} strokeWidth={1.5 * px} />}
    </Group>
  );
}
