import { Group, Line, Text } from 'react-konva';
import { wellsOf } from '../../geometry/stairwell';
import { wallConnections, wallQuad } from '../../geometry/walls';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import { useCanvasColors } from '../colors';

/** On an upper storey: the walls below as thin dashed lines, and the holes where stairs come up. */
export function StoreyBelowLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const building = useProjectStore((s) => s.doc.building);
  const floor = useProjectStore((s) => getFloor(s.doc, activeFloorId));
  const colors = useCanvasColors();
  const below = floor && building.floors[building.floors.indexOf(floor) - 1];
  if (!below) return null;
  const px = 1 / zoom;
  const joined = wallConnections(below.walls);
  return (
    <Group listening={false}>
      {below.walls.map((w) => (
        <Line key={w.id} points={wallQuad(w, joined.get(w.id) ?? { start: false, end: false })} closed stroke={colors.dimLine} strokeWidth={px} dash={[5 * px, 4 * px]} opacity={0.6} />
      ))}
      {wellsOf(building, floor).floor.map((hole, i) => {
        const [xs, ys] = [hole.map((p) => p.x), hole.map((p) => p.y)];
        return (
          <Group key={i}>
            <Line points={hole.flatMap((p) => [p.x, p.y])} closed fill={colors.bg} stroke={colors.symbol} strokeWidth={1.5 * px} />
            <Line points={[hole[0].x, hole[0].y, hole[2].x, hole[2].y]} stroke={colors.symbol} strokeWidth={px} />
            <Line points={[hole[1].x, hole[1].y, hole[3].x, hole[3].y]} stroke={colors.symbol} strokeWidth={px} />
            <Text text="Stairs up from below" x={(Math.min(...xs) + Math.max(...xs)) / 2 - 80 * px} y={Math.max(...ys) + 6 * px} width={160 * px} align="center" fontSize={11 * px} fontFamily="Segoe UI, sans-serif" fill={colors.dimText} />
          </Group>
        );
      })}
    </Group>
  );
}
