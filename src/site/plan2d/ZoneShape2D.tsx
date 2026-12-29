import { useMemo } from 'react';
import { Circle, Group, Line, Text } from 'react-konva';
import { findMaterial } from '../../catalog/materials';
import { polygonCentroid } from '../../geometry/rooms';
import { useCanvasColors, useIsDark } from '../../render2d/colors';
import { canDrag } from '../../render2d/dragging';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { SiteZone, Vec2 } from '../../types/model';
import { area, mainAngle, offsetPolygon, orient } from '../geometry/polygon';
import { scatter, seeded } from '../geometry/random';
import { planBed, type Plant } from '../planting/plantingPlan';
import { siteHandlers } from './dragMove';
import { useTexturePattern } from './texturePattern';

const flat = (points: Vec2[]) => points.flatMap((p) => [p.x, p.y]);

const PLANT_LOOK: Partial<Record<Plant['kind'], { r: number; color: string }>> = {
  maple: { r: 1.5, color: '#5f8f3e' },
  olive: { r: 1.1, color: '#8fa37a' },
  birch: { r: 1.2, color: '#9cb368' },
  cherry: { r: 1.6, color: '#e6b3c4' },
  cypress: { r: 0.6, color: '#3f5f3d' },
  laurel: { r: 0.45, color: '#4c8040' },
  photinia: { r: 0.45, color: '#a3553a' },
  box: { r: 0.3, color: '#3f6b35' },
  lavender: { r: 0.16, color: '#8a78c4' },
  grass: { r: 0.18, color: '#c2b47a' },
  daisy: { r: 0.14, color: '#e8e4d2' },
  echinacea: { r: 0.14, color: '#c97fa6' },
};

/** One outdoor area on the plan, drawn like a landscape architect would: real texture, joints, plants. */
export function ZoneShape2D({ zone, selected }: { zone: SiteZone; selected: boolean }) {
  const zoom = useViewStore((s) => s.twoD.zoom);
  const tool = useSelectionStore((s) => s.tool);
  const def = useProjectStore((s) => findMaterial(s.doc.materials, zone.materialId));
  const colors = useCanvasColors();
  const dark = useIsDark();
  const pattern = useTexturePattern(zone.kind === 'bed' || zone.kind === 'pool' ? undefined : def);
  const handlers = siteHandlers({ type: 'zone', id: zone.id }, zone.boundary, (boundary) =>
    useProjectStore.getState().updateZone(zone.id, { boundary }),
  );
  if (zone.boundary.length < 3) return null;

  const points = flat(zone.boundary);
  const base = zone.kind === 'lawn' ? '#7fa35a' : zone.kind === 'bed' ? '#7a6350' : zone.kind === 'pool' ? '#6cc3d4' : (def?.flatColor ?? '#aaa');
  const c = polygonCentroid(zone.boundary);
  const label = area(zone.boundary) * zoom * zoom > 9000;
  return (
    <Group {...handlers} draggable={canDrag(tool, selected)} opacity={dark ? 0.75 : 1}>
      <Line points={points} closed fill={base} perfectDrawEnabled={false} />
      {pattern && (
        <Line
          points={points}
          closed
          fillPriority="pattern"
          fillPatternImage={pattern.image}
          fillPatternScale={{ x: pattern.scale, y: pattern.scale }}
          fillPatternRotation={zone.kind === 'deck' ? (mainAngle(zone.boundary) * 180) / Math.PI : 0}
          opacity={0.8}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}
      {zone.kind === 'bed' && <BedPlants zone={zone} />}
      {zone.kind === 'pool' && <PoolLines boundary={zone.boundary} />}
      {zone.kind === 'lawn' && <Hatch boundary={zone.boundary} />}
      <Line
        points={points}
        closed
        stroke={selected ? colors.wallSelected : 'rgba(40,40,35,0.6)'}
        strokeWidth={(selected ? 2 : 1) / zoom}
        listening={false}
        perfectDrawEnabled={false}
      />
      {label && (
        <Text
          x={c.x - 60 / zoom}
          y={c.y - 6 / zoom}
          width={120 / zoom}
          align="center"
          text={zone.name}
          fontSize={12 / zoom}
          fill="#ffffff"
          shadowColor="#000000"
          shadowBlur={3}
          shadowOpacity={0.9}
          listening={false}
        />
      )}
    </Group>
  );
}

function BedPlants({ zone }: { zone: SiteZone }) {
  const plants = useMemo(() => planBed(zone).sort((a, b) => (PLANT_LOOK[a.kind]?.r ?? 0) - (PLANT_LOOK[b.kind]?.r ?? 0)), [zone]);
  return (
    <>
      {plants.map((p, i) => {
        const look = PLANT_LOOK[p.kind];
        if (!look) return null;
        const tree = look.r > 0.5;
        return (
          <Circle
            key={i}
            x={p.x}
            y={p.y}
            radius={look.r * p.scale}
            fill={look.color}
            opacity={tree ? 0.45 : 0.9}
            stroke="rgba(30,45,20,0.6)"
            strokeWidth={0.015}
            listening={false}
            perfectDrawEnabled={false}
          />
        );
      })}
    </>
  );
}

function PoolLines({ boundary }: { boundary: Vec2[] }) {
  const line = orient(boundary);
  return (
    <>
      <Line points={flat(offsetPolygon(line, 0.34))} closed stroke="#b9b2a4" strokeWidth={0.03} listening={false} />
      <Line points={flat(offsetPolygon(line, -0.25))} closed stroke="rgba(255,255,255,0.55)" strokeWidth={0.03} listening={false} />
    </>
  );
}

/** Small grass marks, evenly spread. */
function Hatch({ boundary }: { boundary: Vec2[] }) {
  const marks = useMemo(() => {
    const poly = orient(boundary);
    return scatter(poly, Math.max(0.7, Math.sqrt(area(poly) / 300)), 0.15, seeded('hatch'));
  }, [boundary]);
  return (
    <>
      {marks.map(({ x, y }, i) => (
        <Line key={i} points={[x, y, x + 0.03, y - 0.11, x + 0.06, y, x + 0.1, y - 0.08]} stroke="rgba(45,80,25,0.55)" strokeWidth={0.015} listening={false} perfectDrawEnabled={false} />
      ))}
    </>
  );
}
