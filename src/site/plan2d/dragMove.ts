import type Konva from 'konva';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import type { EntityRef, Vec2 } from '../../types/model';

/** Shared mouse behaviour of zones and fences on the plan: click to select, drag to move. */

export function snapToGrid(p: Vec2): Vec2 {
  const { gridSize, snap } = useProjectStore.getState().settings;
  if (!snap.grid || !gridSize) return p;
  // half steps: garden edges rarely sit on whole wall-grid lines
  const g = gridSize / 2;
  return { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g };
}

export function siteHandlers(ref: EntityRef, points: Vec2[], commit: (points: Vec2[]) => void) {
  const selecting = () => useSelectionStore.getState().tool === 'select';
  const onClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!selecting()) return;
    e.cancelBubble = true;
    const sel = useSelectionStore.getState();
    if (e.evt.shiftKey) sel.toggleSelect(ref);
    else sel.select([ref]);
  };
  return {
    onClick,
    onTap: (e: Konva.KonvaEventObject<TouchEvent>) => onClick(e as unknown as Konva.KonvaEventObject<MouseEvent>),
    onDragStart: () => useSelectionStore.getState().select([ref]),
    onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => e.target.position(snapToGrid(e.target.position())),
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true; // the stage pans on drag end
      const { x, y } = e.target.position();
      e.target.position({ x: 0, y: 0 });
      if (x || y) commit(points.map((p) => ({ x: p.x + x, y: p.y + y })));
    },
  };
}
