import { Group, Line, Rect, Text } from 'react-konva';
import { sideFaces } from '../../geometry/roomFaces';
import { formatLength } from '../../geometry/units';
import { normalize, perp, sub } from '../../geometry/vec';
import { wallAngle, wallLength, wallMid } from '../../geometry/walls';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { Room, Wall } from '../../types/model';
import { useCanvasColors } from '../colors';

const OFFSET = 26; // px from wall face to dimension line
const CHAR = 6.1; // px, average digit width at 11 px

/** +1 / -1 for the side facing outdoors, 0 for a wall between two rooms. */
function outside(w: Wall, rooms: Room[]): number {
  const left = rooms.some((r) => sideFaces(w, 'left', r.boundary));
  const right = rooms.some((r) => sideFaces(w, 'right', r.boundary));
  return left && right ? 0 : left ? -1 : 1;
}

/** Wall lengths as drafting dimensions outside the building. Inner walls show theirs only when selected. */
export function DimensionsLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const floor = useProjectStore((s) => getFloor(s.doc, activeFloorId));
  const units = useProjectStore((s) => s.settings.units);
  const selection = useSelectionStore((s) => s.selection);
  const colors = useCanvasColors();
  if (!floor) return null;

  return (
    <>
      {floor.walls.map((w) => {
        const length = wallLength(w);
        if (length * zoom < 34) return null; // no room for a label
        const selected = selection.some((r) => r.type === 'wall' && r.id === w.id);
        const side = outside(w, floor.rooms) || (selected ? 1 : 0);
        if (!side) return null;

        const n = perp(normalize(sub(w.end, w.start)));
        const off = side * (w.thickness / 2 + OFFSET / zoom);
        const mid = wallMid(w);
        let angle = (wallAngle(w) * 180) / Math.PI;
        if (angle > 90.5 || angle < -89.5) angle += 180; // keep text upright
        const half = (length * zoom) / 2;
        const label = formatLength(length, units);
        const gap = label.length * CHAR + 10;
        const ink = selected ? colors.wallSelected : colors.dimLine;
        // drawn in screen pixels around the middle of the dimension line
        return (
          <Group key={w.id} x={mid.x + n.x * off} y={mid.y + n.y * off} rotation={angle} scaleX={1 / zoom} scaleY={1 / zoom} listening={false}>
            <Line points={[-half, 0, half, 0]} stroke={ink} strokeWidth={1} />
            {[-half, half].map((x) => (
              <Group key={x}>
                <Line points={[x, -7, x, 7]} stroke={ink} strokeWidth={1} opacity={0.6} />
                <Line points={[x - 4, 4, x + 4, -4]} stroke={ink} strokeWidth={1.5} />
              </Group>
            ))}
            <Rect x={-gap / 2} y={-8} width={gap} height={16} fill={colors.dimBg} />
            <Text text={label} x={-60} y={-5.5} width={120} align="center" fontSize={11} fontFamily="Segoe UI, sans-serif" fill={selected ? colors.wallSelected : colors.dimText} />
          </Group>
        );
      })}
    </>
  );
}
