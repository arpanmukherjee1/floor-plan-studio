import { Line } from 'react-konva';
import type Konva from 'konva';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { findMaterial } from '../../catalog/materials';
import type { Room } from '../../types/model';
import { mix, useCanvasColors } from '../colors';

const EMPTY: Room[] = [];

/** Room polygons tinted with their floor material. Drawn behind walls; names are in RoomLabels. */
export function RoomsLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const rooms = useProjectStore((s) => getFloor(s.doc, activeFloorId)?.rooms ?? EMPTY);
  const materials = useProjectStore((s) => s.doc.materials);
  const selection = useSelectionStore((s) => s.selection);
  const colors = useCanvasColors();

  const selectedIds = new Set(selection.filter((r) => r.type === 'room').map((r) => r.id));

  const onClick = (e: Konva.KonvaEventObject<MouseEvent>, id: string) => {
    if (useSelectionStore.getState().tool !== 'select') return;
    e.cancelBubble = true;
    useSelectionStore.getState().select([{ type: 'room', id }]);
  };

  return (
    <>
      {rooms.map((r) => {
        if (r.boundary.length < 3) return null;
        const pts = r.boundary.flatMap((p) => [p.x, p.y]);
        const tint = findMaterial(materials, r.floorMaterialId)?.flatColor ?? colors.bg;
        const sel = selectedIds.has(r.id);
        return (
          <Line
            key={r.id}
              points={pts}
              closed
              fill={mix(tint, colors.bg, colors.roomFade)}
              opacity={0.94}
              stroke={sel ? colors.wallSelected : colors.roomStroke}
              strokeWidth={(sel ? 3 : 1) / zoom}
              perfectDrawEnabled={false}
              onClick={(e) => onClick(e, r.id)}
              onTap={(e) => onClick(e as unknown as Konva.KonvaEventObject<MouseEvent>, r.id)}
            />
        );
      })}
    </>
  );
}
