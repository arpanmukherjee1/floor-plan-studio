import { useRef } from 'react';
import { Arc, Circle, Group, Line, Rect } from 'react-konva';
import type Konva from 'konva';
import { findMaterial } from '../../catalog/materials';
import { clampOffset, nearestWall, openingCenter } from '../../geometry/openings';
import { sideFaces } from '../../geometry/roomFaces';
import { closestPointOnSegment } from '../../geometry/vec';
import { wallAngle, wallLength } from '../../geometry/walls';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { Opening, Wall } from '../../types/model';
import { mix, useCanvasColors } from '../colors';
import { canDrag } from '../dragging';

/** Doors, windows and plain openings as architectural symbols, drawn over a gap cut into the wall. Drag them along it. */
export function OpeningsLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const floor = useProjectStore((s) => getFloor(s.doc, activeFloorId));
  const materials = useProjectStore((s) => s.doc.materials);
  const selection = useSelectionStore((s) => s.selection);
  const tool = useSelectionStore((s) => s.tool);
  const colors = useCanvasColors();
  const moved = useRef<Pick<Opening, 'hostWallId' | 'offset'> | null>(null);

  if (!floor) return null;
  const wallMap = new Map<string, Wall>(floor.walls.map((w) => [w.id, w]));
  const selectedIds = new Set(selection.filter((r) => r.type === 'opening').map((r) => r.id));

  const select = (e: Konva.KonvaEventObject<Event>, id: string) => {
    if (useSelectionStore.getState().tool !== 'select') return;
    e.cancelBubble = true;
    useSelectionStore.getState().select([{ type: 'opening', id }]);
  };

  /** Slide along the wall, or jump onto another one that is long enough. */
  const onDragMove = (e: Konva.KonvaEventObject<DragEvent>, o: Opening) => {
    const at = e.target.getStage()!.getRelativePointerPosition()!;
    const host = wallMap.get(o.hostWallId)!;
    const near = nearestWall(at, floor.walls.filter((w) => w.id === host.id || wallLength(w) > o.width + 0.1), 0.5);
    const wall = near?.wall ?? host;
    const along = near?.offset ?? wallLength(wall) * closestPointOnSegment(at, wall.start, wall.end).t;
    const step = e.evt.altKey ? 0.01 : 0.05;
    const offset = clampOffset(Math.round(along / step) / Math.round(1 / step), o.width, wallLength(wall));
    e.target.position(openingCenter(wall, offset));
    e.target.rotation((wallAngle(wall) * 180) / Math.PI);
    moved.current = { hostWallId: wall.id, offset };
  };
  const onDragEnd = (e: Konva.KonvaEventObject<DragEvent>, o: Opening) => {
    e.cancelBubble = true;
    if (moved.current) useProjectStore.getState().updateOpening(floor.id, o.id, moved.current);
    moved.current = null;
  };

  return (
    <>
      {floor.openings.map((o) => {
        const wall = wallMap.get(o.hostWallId);
        if (!wall) return null;
        const c = openingCenter(wall, o.offset);
        const t = wall.thickness;
        // the threshold continues the floor of an adjoining room
        const room = floor.rooms.find((r) => sideFaces(wall, 'left', r.boundary) || sideFaces(wall, 'right', r.boundary));
        const tint = findMaterial(materials, room?.floorMaterialId)?.flatColor ?? colors.bg;
        const ink = selectedIds.has(o.id) ? colors.wallSelected : colors.door;
        const px = 1 / zoom;
        return (
          <Group
            key={o.id}
            x={c.x}
            y={c.y}
            rotation={(wallAngle(wall) * 180) / Math.PI}
            draggable={canDrag(tool, selectedIds.has(o.id))}
            onDragStart={() => useSelectionStore.getState().select([{ type: 'opening', id: o.id }])}
            onDragMove={(e) => onDragMove(e, o)}
            onDragEnd={(e) => onDragEnd(e, o)}
          >
            <Rect
              x={-o.width / 2}
              y={-t / 2 - 0.8 * px}
              width={o.width}
              height={t + 1.6 * px}
              fill={o.kind === 'window' ? colors.bg : mix(tint, colors.bg, colors.roomFade)}
              hitStrokeWidth={10 * px}
              onClick={(e) => select(e, o.id)}
              onTap={(e) => select(e, o.id)}
            />
            {o.kind === 'door' && (o.style === 'roller' || o.style === 'sectional' ? <OverheadDoor o={o} t={t} ink={ink} px={px} /> : o.style === 'sliding' || o.style === 'barn' ? <SlidingDoor o={o} t={t} ink={ink} px={px} /> : <SwingDoor o={o} t={t} ink={ink} px={px} paper={colors.bg} />)}
            {o.kind === 'window' && <Window o={o} t={t} ink={ink} px={px} />}
            {o.kind === 'opening' && (
              <>
                <Line points={[-o.width / 2, -t / 2, o.width / 2, -t / 2]} stroke={ink} strokeWidth={px} dash={[5 * px, 4 * px]} listening={false} />
                <Line points={[-o.width / 2, t / 2, o.width / 2, t / 2]} stroke={ink} strokeWidth={px} dash={[5 * px, 4 * px]} listening={false} />
              </>
            )}
          </Group>
        );
      })}
    </>
  );
}

interface SymbolProps {
  o: Opening;
  t: number;
  ink: string;
  px: number;
}

/** Open leaf plus the quarter circle it sweeps. */
function SwingDoor({ o, t, ink, px, paper }: SymbolProps & { paper: string }) {
  const hinge = o.flipHinge ? 1 : -1;
  const out = o.flipFacing ? -1 : 1;
  const leaf = 0.04;
  const face = (out * t) / 2;
  const hx = (hinge * o.width) / 2;
  // Konva arcs run clockwise on screen from `rotation`
  const rotation = o.flipHinge ? (o.flipFacing ? 180 : 90) : o.flipFacing ? -90 : 0;
  return (
    <>
      <Line points={[-o.width / 2, -t / 2, -o.width / 2, t / 2]} stroke={ink} strokeWidth={1.5 * px} listening={false} />
      <Line points={[o.width / 2, -t / 2, o.width / 2, t / 2]} stroke={ink} strokeWidth={1.5 * px} listening={false} />
      <Arc x={hx} y={face} innerRadius={o.width} outerRadius={o.width} angle={90} rotation={rotation} stroke={ink} strokeWidth={0.9 * px} opacity={0.65} listening={false} />
      <Rect
        x={hinge < 0 ? hx : hx - leaf}
        y={out > 0 ? face : face - o.width}
        width={leaf}
        height={o.width}
        fill={paper}
        stroke={ink}
        strokeWidth={1.1 * px}
        listening={false}
      />
      <Circle x={hx} y={face} radius={1.6 * px} fill={ink} listening={false} />
    </>
  );
}

/** Shut curtain, with the outline of where it rolls or folds up to dashed beside it. */
function OverheadDoor({ o, t, ink, px }: SymbolProps) {
  const up = o.style === 'roller' ? 0.35 : Math.min(2.4, o.height * 0.8);
  return (
    <>
      <Line points={[-o.width / 2, 0, o.width / 2, 0]} stroke={ink} strokeWidth={2 * px} dash={o.flipFacing ? [6 * px, 5 * px] : undefined} listening={false} />
      <Rect x={-o.width / 2} y={t / 2} width={o.width} height={up} stroke={ink} strokeWidth={0.8 * px} dash={[5 * px, 4 * px]} opacity={0.6} listening={false} />
    </>
  );
}

/** Two overlapping panels with an arrow in the opening direction. */
function SlidingDoor({ o, t, ink, px }: SymbolProps) {
  const w = o.width / 2 + 0.03;
  const p = Math.min(0.04, t / 3);
  const dir = o.flipHinge ? 1 : -1;
  return (
    <>
      <Rect x={-o.width / 2} y={-p - px} width={w} height={p} stroke={ink} strokeWidth={1.1 * px} listening={false} />
      <Rect x={o.width / 2 - w} y={px} width={w} height={p} stroke={ink} strokeWidth={1.1 * px} listening={false} />
      <Line
        points={[-dir * 0.16, t / 2 + 6 * px, dir * 0.16, t / 2 + 6 * px, dir * 0.16 - dir * 4 * px, t / 2 + 3 * px]}
        stroke={ink}
        strokeWidth={0.9 * px}
        listening={false}
      />
    </>
  );
}

/** Frame at both faces with the glass line between, mullions for divided styles. */
function Window({ o, t, ink, px }: SymbolProps) {
  const parts = o.style === 'picture' ? 1 : Math.max(1, Math.round(o.width / 0.8));
  return (
    <>
      <Rect x={-o.width / 2} y={-t / 2} width={o.width} height={t} stroke={ink} strokeWidth={1.1 * px} listening={false} />
      <Line points={[-o.width / 2, -0.012, o.width / 2, -0.012]} stroke={ink} strokeWidth={0.8 * px} listening={false} />
      <Line points={[-o.width / 2, 0.012, o.width / 2, 0.012]} stroke={ink} strokeWidth={0.8 * px} listening={false} />
      {Array.from({ length: parts - 1 }, (_, i) => {
        const x = -o.width / 2 + ((i + 1) * o.width) / parts;
        return <Line key={i} points={[x, -t / 4, x, t / 4]} stroke={ink} strokeWidth={1.5 * px} listening={false} />;
      })}
    </>
  );
}
