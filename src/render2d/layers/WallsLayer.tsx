import { useMemo, useRef } from 'react';
import { Line } from 'react-konva';
import type Konva from 'konva';
import { moveWall } from '../../geometry/moveWalls';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { wallConnections, wallQuad } from '../../geometry/walls';
import type { Floor, Vec2, Wall } from '../../types/model';
import { useCanvasColors } from '../colors';
import { canDrag } from '../dragging';

const EMPTY: Wall[] = [];

/** Wall footprints with mitred ends: click to select, drag to push the wall sideways. */
export function WallsLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const walls = useProjectStore((s) => getFloor(s.doc, activeFloorId)?.walls ?? EMPTY);
  const selection = useSelectionStore((s) => s.selection);
  const hovered = useSelectionStore((s) => s.hovered);
  const tool = useSelectionStore((s) => s.tool);
  const colors = useCanvasColors();
  const pressed = useRef<Vec2 | null>(null);
  const drag = useRef<{ floor: Floor; from: Vec2 } | null>(null);

  const conn = useMemo(() => wallConnections(walls), [walls]);
  const selectedIds = useMemo(
    () => new Set(selection.filter((r) => r.type === 'wall').map((r) => r.id)),
    [selection],
  );

  const onClick = (e: Konva.KonvaEventObject<MouseEvent>, id: string) => {
    if (useSelectionStore.getState().tool !== 'select') return; // let the stage handle draw tools
    e.cancelBubble = true;
    const ref = { type: 'wall' as const, id };
    if (e.evt.shiftKey) useSelectionStore.getState().toggleSelect(ref);
    else useSelectionStore.getState().select([ref]);
  };

  const pointer = (e: Konva.KonvaEventObject<DragEvent>) => e.target.getStage()!.getRelativePointerPosition()!;
  const onDragStart = (e: Konva.KonvaEventObject<DragEvent>, id: string) => {
    const floor = getFloor(useProjectStore.getState().doc, activeFloorId);
    if (!floor) return;
    // measured from the press, not from where the drag was recognised a few pixels later
    drag.current = { floor, from: pressed.current ?? pointer(e) };
    useSelectionStore.getState().select([{ type: 'wall', id }]);
    useProjectStore.getState().beginHistoryGroup();
  };
  const onDragMove = (e: Konva.KonvaEventObject<DragEvent>, id: string) => {
    e.target.position({ x: 0, y: 0 }); // the outline follows from the document
    if (!drag.current) return;
    const { floor, from } = drag.current;
    const to = pointer(e);
    const next = moveWall(floor, id, { x: to.x - from.x, y: to.y - from.y });
    useProjectStore.getState().setWalls(floor.id, next.walls, next.openings);
  };
  const onDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    e.cancelBubble = true;
    drag.current = null;
    useProjectStore.getState().endHistoryGroup();
  };

  return (
    <>
      {walls.map((w) => {
        const flags = conn.get(w.id) ?? { start: false, end: false };
        const pts = wallQuad(w, flags);
        if (pts.length === 0) return null;
        const isSel = selectedIds.has(w.id);
        const isHover = hovered?.type === 'wall' && hovered.id === w.id;
        return (
          <Line
            key={w.id}
            points={pts}
            closed
            fill={isSel ? colors.wallSelected : isHover ? colors.wallHover : colors.wall}
            // same colour as the fill: hides hairline seams where walls join
            stroke={isSel ? colors.wallSelected : isHover ? colors.wallHover : colors.wall}
            strokeWidth={0.75 / zoom}
            hitStrokeWidth={12 / zoom}
            perfectDrawEnabled={false}
            draggable={canDrag(tool, isSel)}
            onPointerDown={(e) => (pressed.current = e.target.getStage()!.getRelativePointerPosition())}
            onDragStart={(e) => onDragStart(e, w.id)}
            onDragMove={(e) => onDragMove(e, w.id)}
            onDragEnd={onDragEnd}
            onMouseEnter={() => useSelectionStore.getState().setHovered({ type: 'wall', id: w.id })}
            onMouseLeave={() => useSelectionStore.getState().setHovered(null)}
            onClick={(e) => onClick(e, w.id)}
            onTap={(e) => onClick(e as unknown as Konva.KonvaEventObject<MouseEvent>, w.id)}
          />
        );
      })}
    </>
  );
}
