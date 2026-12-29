import { Arc, Group, Line, Rect } from 'react-konva';
import type Konva from 'konva';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { openingCenter } from '../../geometry/openings';
import { wallAngle } from '../../geometry/walls';
import type { Wall } from '../../types/model';
import { useCanvasColors } from '../colors';

/** Door/window symbols. The gap rect paints over the wall (a cheap "cut"); door arcs + window panes on top. */
export function OpeningsLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const floor = useProjectStore((s) => getFloor(s.doc, activeFloorId));
  const selection = useSelectionStore((s) => s.selection);
  const colors = useCanvasColors();

  if (!floor) return null;
  const wallMap = new Map<string, Wall>(floor.walls.map((w) => [w.id, w]));
  const selectedIds = new Set(selection.filter((r) => r.type === 'opening').map((r) => r.id));
  const lw = 1.5 / zoom;

  const select = (e: Konva.KonvaEventObject<MouseEvent>, id: string) => {
    if (useSelectionStore.getState().tool !== 'select') return;
    e.cancelBubble = true;
    useSelectionStore.getState().select([{ type: 'opening', id }]);
  };

  return (
    <>
      {floor.openings.map((o) => {
        const wall = wallMap.get(o.hostWallId);
        if (!wall) return null;
        const c = openingCenter(wall, o.offset);
        const deg = (wallAngle(wall) * 180) / Math.PI;
        const w = o.width;
        const t = wall.thickness;
        const sel = selectedIds.has(o.id);

        const hx = o.flipHinge ? w / 2 : -w / 2;
        const arcRotation = o.flipHinge ? (o.flipFacing ? 180 : 90) : o.flipFacing ? -90 : 0;

        return (
          <Group key={o.id} x={c.x} y={c.y} rotation={deg}>
            {/* gap: paint over the wall */}
            <Rect
              x={-w / 2}
              y={-(t / 2 + 0.012)}
              width={w}
              height={t + 0.024}
              fill={colors.bg}
              stroke={sel ? colors.wallSelected : undefined}
              strokeWidth={sel ? lw : 0}
              onClick={(e) => select(e, o.id)}
            />
            {o.kind === 'door' && (
              <Arc
                x={hx}
                y={0}
                innerRadius={0}
                outerRadius={w}
                angle={90}
                rotation={arcRotation}
                stroke={sel ? colors.wallSelected : colors.opening}
                strokeWidth={lw}
                fillEnabled={false}
                listening={false}
              />
            )}
            {o.kind !== 'door' && (
              <>
                <Line
                  points={[-w / 2, -t / 6, w / 2, -t / 6]}
                  stroke={sel ? colors.wallSelected : colors.opening}
                  strokeWidth={lw}
                  listening={false}
                />
                <Line
                  points={[-w / 2, t / 6, w / 2, t / 6]}
                  stroke={sel ? colors.wallSelected : colors.opening}
                  strokeWidth={lw}
                  listening={false}
                />
              </>
            )}
          </Group>
        );
      })}
    </>
  );
}
