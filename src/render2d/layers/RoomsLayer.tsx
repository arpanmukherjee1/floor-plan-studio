import { Fragment } from 'react';
import { Label, Line, Tag, Text } from 'react-konva';
import type Konva from 'konva';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { polygonCentroid } from '../../geometry/rooms';
import { formatArea } from '../../geometry/units';
import type { Room } from '../../types/model';
import { useCanvasColors } from '../colors';

const EMPTY: Room[] = [];

/** Filled room polygons with name + area labels. Drawn behind walls. */
export function RoomsLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const rooms = useProjectStore((s) => getFloor(s.doc, activeFloorId)?.rooms ?? EMPTY);
  const units = useProjectStore((s) => s.settings.units);
  const selection = useSelectionStore((s) => s.selection);
  const colors = useCanvasColors();

  const selectedIds = new Set(selection.filter((r) => r.type === 'room').map((r) => r.id));
  const fontSize = 13 / zoom;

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
        const c = polygonCentroid(r.boundary);
        const sel = selectedIds.has(r.id);
        return (
          <Fragment key={r.id}>
            <Line
              points={pts}
              closed
              fill={colors.room}
              stroke={sel ? colors.wallSelected : colors.roomStroke}
              strokeWidth={(sel ? 1.5 : 1) / zoom}
              perfectDrawEnabled={false}
              onClick={(e) => onClick(e, r.id)}
            />
            <Label x={c.x} y={c.y} listening={false}>
              <Tag fill={colors.dimBg} cornerRadius={3 / zoom} />
              <Text
                text={`${r.name}\n${formatArea(r.areaSqm, units)}`}
                fontSize={fontSize}
                fill={colors.dimText}
                align="center"
                padding={4 / zoom}
                perfectDrawEnabled={false}
              />
            </Label>
          </Fragment>
        );
      })}
    </>
  );
}
