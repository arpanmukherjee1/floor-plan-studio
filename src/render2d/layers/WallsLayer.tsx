import { useMemo } from 'react';
import { Line } from 'react-konva';
import type Konva from 'konva';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { wallConnections, wallQuad } from '../../geometry/walls';
import type { Wall } from '../../types/model';
import { useCanvasColors } from '../colors';

const EMPTY: Wall[] = [];

/** Renders wall footprints as filled, miter-extended quads; handles selection/hover. */
export function WallsLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const walls = useProjectStore((s) => getFloor(s.doc, activeFloorId)?.walls ?? EMPTY);
  const selection = useSelectionStore((s) => s.selection);
  const hovered = useSelectionStore((s) => s.hovered);
  const colors = useCanvasColors();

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
            perfectDrawEnabled={false}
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
