import { memo, useMemo, useState } from 'react';
import { Group, Line, Shape } from 'react-konva';
import type Konva from 'konva';
import { useCanvasColors, type CanvasColors } from '../render2d/colors';
import { snapToGrid } from '../site/plan2d/dragMove';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useSelectionStore, type Tool } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import type { EntityRef, StructuralMember, SurfaceMarking, Vec2 } from '../types/model';
import { changeMarkings, changeMembers, moveMarking, moveMember } from './edit';

/**
 * Columns, beams and terraces of the storey, and the markings on its floor (on the ground storey also those outside).
 * Only what is selected can be dragged: they cover much of the plan, and a drag there should draw a selection frame.
 * Strokes are in screen pixels, so zooming redraws without touching any of the shapes.
 */

const NO_MEMBERS: StructuralMember[] = [];
const NO_MARKINGS: SurfaceMarking[] = [];

export function StructureLayer2D() {
  const floorId = useViewStore((s) => s.activeFloorId);
  const showStructure = useViewStore((s) => s.showStructure);
  const members = useProjectStore((s) => getFloor(s.doc, floorId)?.structure ?? NO_MEMBERS);
  const all = useProjectStore((s) => s.doc.site.markings ?? NO_MARKINGS);
  const ground = useProjectStore((s) => s.doc.building.floors[0]?.id === floorId);
  const selection = useSelectionStore((s) => s.selection);
  const tool = useSelectionStore((s) => s.tool);
  const colors = useCanvasColors();
  const [shift, setShift] = useState<Vec2 | null>(null); // the rest of the selection follows the one being dragged

  const markings = useMemo(() => all.filter((m) => (m.floorId ? m.floorId === floorId : ground)), [all, floorId, ground]);
  const chosen = useMemo(() => new Set(selection.map((r) => r.id)), [selection]);
  // terraces lie under everything; columns come last, so a click where beams meet on one picks the column
  const sorted = useMemo(() => [...members].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)), [members]);

  const refsFor = (type: 'member' | 'marking', id: string, single: boolean): EntityRef[] => {
    const group = type === 'marking' && !single ? all.find((m) => m.id === id)?.group : undefined;
    return group ? all.filter((m) => m.group === group && m.floorId === all.find((x) => x.id === id)?.floorId).map((m) => ({ type, id: m.id })) : [{ type, id }];
  };

  const handlers = (type: 'member' | 'marking', id: string) => {
    const click = (e: Konva.KonvaEventObject<MouseEvent>, single = false) => {
      if (useSelectionStore.getState().tool !== 'select') return;
      e.cancelBubble = true;
      const sel = useSelectionStore.getState();
      if (e.evt.shiftKey && type === 'member') sel.toggleSelect({ type, id });
      else sel.select(refsFor(type, id, single));
    };
    return {
      onClick: (e: Konva.KonvaEventObject<MouseEvent>) => {
        if (e.evt.detail < 2) click(e); // the second click of a double click must not take the group again
      },
      onDblClick: (e: Konva.KonvaEventObject<MouseEvent>) => click(e, true),
      onTap: (e: Konva.KonvaEventObject<TouchEvent>) => click(e as unknown as Konva.KonvaEventObject<MouseEvent>),
      onDragStart: () => {
        const sel = useSelectionStore.getState();
        if (!sel.selection.some((r) => r.id === id)) sel.select(refsFor(type, id, false));
      },
      onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => {
        const at = snapToGrid(e.target.position());
        e.target.position(at);
        setShift(at);
      },
      onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
        e.cancelBubble = true; // the stage pans on drag end
        const { x, y } = e.target.position();
        e.target.position({ x: 0, y: 0 });
        setShift(null);
        if (!x && !y) return;
        const refs = useSelectionStore.getState().selection;
        const store = useProjectStore.getState();
        const ids = (t: EntityRef['type']) => refs.filter((r) => r.type === t).map((r) => r.id);
        store.beginHistoryGroup();
        if (floorId) changeMembers(floorId, ids('member'), (m) => moveMember(m, x, y));
        changeMarkings(ids('marking'), (m) => moveMarking(m, x, y));
        store.endHistoryGroup();
      },
    };
  };

  return (
    <>
      {markings.map((m) => (
        <Marking key={m.id} m={m} selected={chosen.has(m.id)} at={chosen.has(m.id) ? shift : null} tool={tool} colors={colors} handlers={handlers('marking', m.id)} />
      ))}
      {showStructure && sorted.map((m) => (
        <Member key={m.id} m={m} selected={chosen.has(m.id)} at={chosen.has(m.id) ? shift : null} tool={tool} colors={colors} handlers={handlers('member', m.id)} />
      ))}
    </>
  );
}

const ORDER: StructuralMember['kind'][] = ['step', 'stripFooting', 'footing', 'purlin', 'brace', 'beam', 'truss', 'column'];

interface PartProps<T> {
  m: T;
  selected: boolean;
  at: Vec2 | null;
  tool: Tool;
  colors: CanvasColors;
  handlers: object;
}

/** Handlers are made anew every time but always do the same for one id. */
const same = <T,>(a: PartProps<T>, b: PartProps<T>) => a.m === b.m && a.selected === b.selected && a.at === b.at && a.tool === b.tool && a.colors === b.colors;

const Marking = memo(function Marking({ m, selected, at, tool, colors, handlers }: PartProps<SurfaceMarking>) {
  const points = m.points.flatMap((p) => [p.x, p.y]);
  // white paint would vanish on white paper
  const ink = selected ? colors.wallSelected : isPale(m.color) ? (m.floorId ? '#9aa0a8' : '#ffffff') : m.color;
  return (
    <Group x={at?.x ?? 0} y={at?.y ?? 0} draggable={selected && tool === 'select'} {...handlers}>
      {m.filled ? (
        <Line points={points} closed fill={ink} opacity={0.85} perfectDrawEnabled={false} />
      ) : (
        <>
          <Line points={points} closed={m.closed} stroke={ink} strokeWidth={m.width} dash={m.dash ? [m.dash, m.dash] : undefined} lineJoin="miter" hitStrokeWidth={Math.max(m.width, 0.35)} fillEnabled={false} perfectDrawEnabled={false} />
          {/* a hairline keeps thin lines visible from far away */}
          <Line points={points} closed={m.closed} stroke={ink} strokeWidth={0.8} strokeScaleEnabled={false} opacity={m.dash ? 0.25 : 1} fillEnabled={false} listening={false} perfectDrawEnabled={false} />
        </>
      )}
    </Group>
  );
}, same);

const isPale = (hex: string): boolean => /^#[ef]/i.test(hex) && /^#..[ef]/i.test(hex) && /^#....[c-f]/i.test(hex);

const Member = memo(function Member({ m, selected, at, tool, colors, handlers }: PartProps<StructuralMember>) {
  const ink = selected ? colors.wallSelected : colors.wall;
  const { w, d, shape } = m.section;
  const place = { x: at?.x ?? 0, y: at?.y ?? 0, draggable: selected && tool === 'select', ...handlers };
  const upright = Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z) < 1e-3;
  if (upright) {
    const footing = m.kind === 'footing';
    const deg = ((m.rotation ?? 0) * 180) / Math.PI;
    const t = Math.max(0.02, d * 0.08);
    return (
      <Group {...place}>
        <Shape
          x={m.from.x}
          y={m.from.z}
          rotation={deg}
          fill={footing ? undefined : ink}
          stroke={ink}
          strokeWidth={footing ? 0.8 : 1}
          strokeScaleEnabled={false}
          dash={footing ? [5, 4] : undefined}
          opacity={footing && !selected ? 0.5 : 1}
          perfectDrawEnabled={false}
          sceneFunc={(ctx, node) => {
            ctx.beginPath();
            if (shape === 'I') {
              ctx.rect(-w / 2, -d / 2, w, t);
              ctx.rect(-w / 2, d / 2 - t, w, t);
              ctx.rect(-t / 2, -d / 2, t, d);
            } else if (shape === 'round') ctx.arc(0, 0, w / 2, 0, Math.PI * 2, false);
            else ctx.rect(-w / 2, -d / 2, w, d);
            ctx.fillStrokeShape(node);
          }}
          hitFunc={(ctx, node) => {
            if (footing) return; // the column on it is what one means
            const [a, b] = [Math.max(w, 0.35), Math.max(d, 0.35)];
            ctx.beginPath();
            ctx.rect(-a / 2, -b / 2, a, b);
            ctx.closePath();
            ctx.fillShape(node);
          }}
        />
      </Group>
    );
  }
  const l = Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z);
  const n = { x: (-(m.to.z - m.from.z) / l) * (w / 2), y: ((m.to.x - m.from.x) / l) * (w / 2) };
  const outline = [m.from.x + n.x, m.from.z + n.y, m.to.x + n.x, m.to.z + n.y, m.to.x - n.x, m.to.z - n.y, m.from.x - n.x, m.from.z - n.y];
  if (m.kind === 'step')
    return (
      <Group {...place}>
        <Line points={outline} closed fill={colors.bg} stroke={selected ? ink : colors.dimLine} strokeWidth={selected ? 1.5 : 0.7} strokeScaleEnabled={false} opacity={0.9} perfectDrawEnabled={false} />
      </Group>
    );
  if (m.kind === 'stripFooting' || m.kind === 'footing')
    return (
      <Group {...place}>
        <Line points={outline} closed stroke={ink} strokeWidth={0.8} strokeScaleEnabled={false} dash={[5, 4]} opacity={selected ? 1 : 0.5} fillEnabled={false} perfectDrawEnabled={false} />
      </Group>
    );
  // overhead: beams as their outline, light members as one line
  const light = m.kind === 'purlin' || m.kind === 'brace' || m.section.shape === 'round';
  return (
    <Group {...place}>
      <Line
        points={light ? [m.from.x, m.from.z, m.to.x, m.to.z] : outline}
        closed={!light}
        stroke={ink}
        strokeWidth={selected ? 2 : light ? 0.7 : 0.9}
        strokeScaleEnabled={false}
        dash={light ? [7, 4] : undefined}
        opacity={selected ? 1 : light ? 0.28 : 0.6}
        fillEnabled={false}
        hitStrokeWidth={7}
        perfectDrawEnabled={false}
      />
    </Group>
  );
}, same);
