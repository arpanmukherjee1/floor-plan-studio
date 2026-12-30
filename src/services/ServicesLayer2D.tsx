import { Circle, Group, Line, Path } from 'react-konva';
import type Konva from 'konva';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import { useCanvasColors } from '../render2d/colors';
import { canDrag } from '../render2d/dragging';
import type { ServiceRun } from '../types/model';
import { editServices } from './edit';
import { kindOf, systemInfo } from './kinds';

const CABLES = ['power', 'lighting', 'data', 'fire'];

/** Line width on screen, px: buried drains thick, cables thin. */
const weight = (r: ServiceRun): number => (CABLES.includes(r.system) ? 1 : r.size >= 100 ? 3 : r.size >= 40 ? 2.4 : 1.8);
const dash = (r: ServiceRun): number[] | undefined => (['rainwater', 'data', 'hotWater'].includes(r.system) || r.label === 'Return' ? [7, 4] : undefined);

/** Symbols and runs of the systems switched on, above the furniture. Symbols can be picked and dragged. */
export function ServicesLayer2D() {
  const floorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const visible = useViewStore((s) => s.visibleSystems);
  const services = useProjectStore((s) => getFloor(s.doc, floorId)?.services);
  const selection = useSelectionStore((s) => s.selection);
  const tool = useSelectionStore((s) => s.tool);
  const colors = useCanvasColors();
  if (!floorId || !services || !visible.length) return null;

  const selected = new Set(selection.filter((r) => r.type === 'servicePoint').map((r) => r.id));
  const circuits = new Set(services.points.filter((p) => selected.has(p.id) && p.circuitId).map((p) => p.circuitId));
  const runs = services.runs.filter((r) => visible.includes(r.system) && r.path.some((p) => Math.hypot(p.x - r.path[0].x, p.z - r.path[0].z) > 0.05));
  // a symbol unit is one millimetre on paper; on screen about 5 px, but never larger than life by much
  const k = Math.min(5 / zoom, 0.12);
  const px = 1 / zoom;

  const pick = (e: Konva.KonvaEventObject<Event>, id: string) => {
    if (useSelectionStore.getState().tool !== 'select') return;
    e.cancelBubble = true;
    useSelectionStore.getState().select([{ type: 'servicePoint', id }]);
  };

  return (
    <>
      {runs.map((r) => (
        <Line
          key={r.id}
          points={r.path.flatMap((p) => [p.x, p.z])}
          stroke={systemInfo(r.system).color}
          strokeWidth={weight(r) * (r.circuitId && circuits.has(r.circuitId) ? 2.4 : 1) * px}
          opacity={CABLES.includes(r.system) ? 0.6 : 0.85}
          dash={dash(r)?.map((d) => d * px)}
          lineJoin="round"
          listening={false}
          perfectDrawEnabled={false}
        />
      ))}
      {services.points
        .filter((p) => visible.includes(p.system))
        .map((p) => {
          const { symbol, wall } = kindOf(p.kind);
          const on = selected.has(p.id);
          const ink = systemInfo(p.system).color;
          return (
            <Group
              key={p.id}
              name="service-point"
              x={p.position.x}
              y={p.position.z}
              rotation={(p.rotationY * 180) / Math.PI}
              onMouseDown={(e) => tool === 'select' && (e.cancelBubble = true)}
              onClick={(e) => pick(e, p.id)}
              onTap={(e) => pick(e, p.id)}
              onMouseEnter={() => useSelectionStore.getState().setHovered({ type: 'servicePoint', id: p.id })}
              onMouseLeave={() => useSelectionStore.getState().setHovered(null)}
              draggable={canDrag(tool, on)}
              onDragStart={(e) => pick(e, p.id)}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                const { x, y } = e.target.position();
                // back first: when it snaps to where it was, nothing would draw it again
                e.target.position({ x: p.position.x, y: p.position.z });
                editServices(floorId, [{ do: 'move', id: p.id, at: { x, y } }]);
              }}
            >
              <Circle y={wall ? 1.3 * k : 0} radius={2.6 * k} fill={on ? colors.wallSelected : colors.bg} opacity={on ? 0.25 : 0.75} perfectDrawEnabled={false} />
              {symbol.map((m, i) => (
                <Path key={i} data={m.d} scaleX={k} scaleY={k} stroke={on ? colors.wallSelected : ink} strokeWidth={1.4} strokeScaleEnabled={false} fill={m.fill ? (on ? colors.wallSelected : ink) : undefined} listening={false} perfectDrawEnabled={false} />
              ))}
            </Group>
          );
        })}
    </>
  );
}
