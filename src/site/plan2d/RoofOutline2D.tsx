import { useMemo } from 'react';
import { Line } from 'react-konva';
import { useIsDark } from '../../render2d/colors';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import { floorOutlines, topFloor } from '../geometry/buildingOutline';
import { offsetPolygon } from '../geometry/polygon';
import { pitchedRoof } from '../geometry/roof';

/** Dashed roof edge with ridge and hip lines, as on an architect's plan. */
export function RoofOutline2D() {
  const building = useProjectStore((s) => s.doc.building);
  const roof = useProjectStore((s) => s.doc.site.roof);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const dark = useIsDark();
  const lines = useMemo(() => {
    const floor = topFloor(building);
    const { kind } = roof;
    if (!floor || kind === 'none') return [];
    return floorOutlines(floor).flatMap((outline) => {
      const edge = offsetPolygon(outline, roof.overhang);
      const out = [[...edge, edge[0]].flatMap((p) => [p.x, p.y])];
      const pitched = kind === 'flat' ? null : pitchedRoof(outline, kind, roof.pitchDeg, roof.overhang, 0);
      pitched?.ridges.forEach(([a, b]) => out.push([a.x, a.z, b.x, b.z]));
      return out;
    });
  }, [building, roof]);
  return (
    <>
      {lines.map((points, i) => (
        <Line key={i} points={points} stroke={dark ? '#94a3b8' : '#64748b'} strokeWidth={1.2 / zoom} dash={[7 / zoom, 5 / zoom]} listening={false} />
      ))}
    </>
  );
}
