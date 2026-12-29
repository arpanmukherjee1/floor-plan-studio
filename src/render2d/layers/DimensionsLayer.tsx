import { Label, Tag, Text } from 'react-konva';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import { wallAngle, wallLength, wallMid } from '../../geometry/walls';
import { normalize, perp, sub } from '../../geometry/vec';
import { formatLength } from '../../geometry/units';
import type { Wall } from '../../types/model';
import { useCanvasColors } from '../colors';

const EMPTY: Wall[] = [];

/** Per-wall length labels (pill-backed text, constant screen size). */
export function DimensionsLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const walls = useProjectStore((s) => getFloor(s.doc, activeFloorId)?.walls ?? EMPTY);
  const units = useProjectStore((s) => s.settings.units);
  const colors = useCanvasColors();

  const fontSize = 12 / zoom;
  const offset = 14 / zoom;

  return (
    <>
      {walls.map((w) => {
        const L = wallLength(w);
        if (L < 0.05) return null;
        const m = wallMid(w);
        const dir = normalize(sub(w.end, w.start));
        const n = perp(dir);
        const pos = { x: m.x + n.x * offset, y: m.y + n.y * offset };
        let deg = (wallAngle(w) * 180) / Math.PI;
        if (deg > 90 || deg < -90) deg += 180; // keep text upright
        return (
          <Label key={w.id} x={pos.x} y={pos.y} rotation={deg} listening={false}>
            <Tag
              fill={colors.dimBg}
              cornerRadius={3 / zoom}
              offsetX={0}
              offsetY={0}
            />
            <Text
              text={formatLength(L, units)}
              fontSize={fontSize}
              fill={colors.dimText}
              padding={3 / zoom}
              perfectDrawEnabled={false}
            />
          </Label>
        );
      })}
    </>
  );
}
