import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Maximize, Minus, Plus } from 'lucide-react';
import { formatLength } from '../../geometry/units';
import { dot, normalize, perp, sub } from '../../geometry/vec';
import { wallConnections, wallQuad } from '../../geometry/walls';
import type { Units, Vec2 } from '../../types/model';
import { scanToPlanPoint } from '../scanToPlan';
import { useScanStore } from '../scanStore';
import type { PlanDraft, RoomScan } from '../types';
import type { TopView } from '../view/topView';
import { DraftItemShape, DraftOpeningShape, DimensionLabel } from './planShapes';
import { dragOpening, draftRooms, draftToWalls, moveWall, patchItem, roomDimensions, type Dimension } from './draftOps';

/** Top view of the scan with everything that was detected drawn on top. Drag to correct, tap to select. */

export type Selection = { type: 'wall' | 'opening' | 'item'; id: string } | null;
export interface Layers {
  scan: boolean;
  walls: boolean;
  openings: boolean;
  items: boolean;
  path: boolean;
}

interface Props {
  draft: PlanDraft;
  scan: RoomScan;
  top: TopView | null;
  layers: Layers;
  scanOpacity: number;
  units: Units;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onMeasure: (d: Dimension) => void;
}

interface View {
  x: number;
  y: number;
  /** Visible width in metres. */
  width: number;
}

interface Drag {
  target: Selection;
  from: Vec2;
  view: View;
  start: PlanDraft;
  moved: boolean;
}

export function PlanEditor({ draft, scan, top, layers, scanOpacity, units, selection, onSelect, onMeasure }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 1, h: 1 });
  const drag = useRef<Drag | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);
  const { edit, markStep } = useScanStore.getState();

  const walls = useMemo(() => draftToWalls(draft), [draft]);
  const quads = useMemo(() => {
    const links = wallConnections(walls);
    return new Map(walls.map((w) => [w.id, wallQuad(w, links.get(w.id)!)]));
  }, [walls]);
  const rooms = useMemo(() => draftRooms(draft), [draft]);
  const image = useMemo(() => top?.image.toDataURL('image/webp', 0.9), [top]);
  const path = useMemo(() => scan.path.map(([x, z]) => scanToPlanPoint([x, 0, z], draft.placement)), [scan.path, draft.placement]);

  const fit = (): View => {
    const pts = draft.walls.flatMap((w) => [w.start, w.end]);
    if (!pts.length) return { x: -1, y: -1, width: 8 };
    const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x));
    const y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
    const width = Math.max((x1 - x0) * 1.12 + 0.8, ((y1 - y0) * 1.12 + 0.8) * (size.w / size.h));
    return { x: (x0 + x1) / 2 - width / 2, y: (y0 + y1) / 2 - (width * size.h) / size.w / 2, width };
  };
  const [view, setView] = useState<View | null>(null);
  const v = view ?? fit();
  const pixel = v.width / size.w; // metres per screen pixel, keeps lines and text the same size at any zoom

  useEffect(() => {
    const el = svg.current!;
    const measure = () => setSize({ w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, []);

  const toPlan = (e: { clientX: number; clientY: number }, from = v): Vec2 => {
    const r = svg.current!.getBoundingClientRect();
    const k = from.width / r.width;
    return { x: from.x + (e.clientX - r.left) * k, y: from.y + (e.clientY - r.top) * k };
  };
  const zoom = (k: number, at: Vec2 = { x: v.x + v.width / 2, y: v.y + (v.width * size.h) / size.w / 2 }) => {
    const width = Math.min(60, Math.max(1.5, v.width * k));
    const f = width / v.width;
    setView({ x: at.x - (at.x - v.x) * f, y: at.y - (at.y - v.y) * f, width });
  };

  const press = (e: ReactPointerEvent, target: Selection) => {
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch.current = 0;
    drag.current = fingers.current.size > 1 ? null : { target, from: toPlan(e), view: v, start: draft, moved: false };
  };

  const move = (e: ReactPointerEvent) => {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()];
      const spread = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) zoom(pinch.current / spread, toPlan({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }));
      pinch.current = spread;
      return;
    }
    const d = drag.current;
    if (!d) return;
    const at = toPlan(e, d.view);
    const by = sub(at, d.from);
    if (!d.moved) {
      if (Math.hypot(by.x, by.y) < 4 * pixel) return;
      d.moved = true;
      if (d.target) {
        markStep();
        onSelect(d.target);
      }
    }
    const { target, start } = d;
    if (!target) setView({ ...d.view, x: d.view.x - by.x, y: d.view.y - by.y });
    else if (target.type === 'wall') {
      const w = start.walls.find((x) => x.id === target.id)!;
      const distance = Math.round(dot(by, perp(normalize(sub(w.end, w.start)))) * 100) / 100;
      edit(() => moveWall(start, target.id, distance), { step: false });
    } else if (target.type === 'opening') edit(() => dragOpening(start, target.id, at), { step: false });
    else {
      const c = start.items.find((x) => x.id === target.id)!.center;
      edit(() => patchItem(start, target.id, { center: { x: c.x + by.x, y: c.y + by.y } }), { step: false });
    }
  };

  const release = (e: ReactPointerEvent) => {
    fingers.current.delete(e.pointerId);
    pinch.current = 0;
    if (drag.current && !drag.current.moved) onSelect(drag.current.target);
    drag.current = null;
  };

  const isSelected = (type: NonNullable<Selection>['type'], id: string) => selection?.type === type && selection.id === id;

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svg}
        data-testid="scan-plan"
        viewBox={`${v.x} ${v.y} ${v.width} ${(v.width * size.h) / size.w}`}
        className="h-full w-full cursor-grab touch-none select-none bg-neutral-200/70 active:cursor-grabbing dark:bg-neutral-950"
        onPointerDown={(e) => press(e, null)}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onWheel={(e) => zoom(Math.exp(e.deltaY * 0.001), toPlan(e))}
      >
        {layers.scan && top && (
          <image
            href={image}
            opacity={scanOpacity}
            x={top.x * draft.placement.scale + draft.placement.offset.x}
            y={top.y * draft.placement.scale + draft.placement.offset.z}
            width={top.width * draft.placement.scale}
            height={top.height * draft.placement.scale}
            preserveAspectRatio="none"
          />
        )}
        {!layers.scan && layers.walls && rooms.map((r, i) => <polygon key={i} points={r.inner.map((p) => `${p.x},${p.y}`).join(' ')} className="fill-sky-500/10" />)}

        {layers.items &&
          draft.items.map((i) => (
            <DraftItemShape key={i.id} item={i} pixel={pixel} selected={isSelected('item', i.id)} onPointerDown={(e) => press(e, { type: 'item', id: i.id })} />
          ))}

        {layers.walls &&
          draft.walls.map((w) => {
            const chosen = isSelected('wall', w.id);
            const quad = quads.get(w.id);
            return (
              <g key={w.id} data-testid="draft-wall" className="cursor-move" onPointerDown={(e) => press(e, { type: 'wall', id: w.id })}>
                {quad ? (
                  <polygon points={quad.join(' ')} className={chosen ? 'fill-sky-500' : w.confidence < 0.6 ? 'fill-amber-600' : 'fill-neutral-700 dark:fill-neutral-300'} />
                ) : (
                  <line x1={w.start.x} y1={w.start.y} x2={w.end.x} y2={w.end.y} strokeWidth={3 * pixel} strokeDasharray={`${8 * pixel} ${6 * pixel}`} className={chosen ? 'stroke-sky-500' : 'stroke-neutral-500'} />
                )}
                <line x1={w.start.x} y1={w.start.y} x2={w.end.x} y2={w.end.y} stroke="transparent" strokeWidth={Math.max(w.thickness, 18 * pixel)} />
              </g>
            );
          })}

        {layers.openings &&
          draft.openings.map((o) => {
            const wall = draft.walls.find((w) => w.id === o.wallId);
            if (!wall?.include) return null;
            return <DraftOpeningShape key={o.id} opening={o} wall={wall} pixel={pixel} selected={isSelected('opening', o.id)} onPointerDown={(e) => press(e, { type: 'opening', id: o.id })} />;
          })}

        {layers.path && path.length > 1 && (
          <polyline points={path.map((p) => `${p[0]},${p[2]}`).join(' ')} fill="none" strokeWidth={2 * pixel} strokeDasharray={`${pixel} ${5 * pixel}`} strokeLinecap="round" className="pointer-events-none stroke-sky-500" />
        )}

        {layers.walls &&
          rooms.map((r, i) =>
            roomDimensions(r, layers.items ? draft.items.filter((x) => x.include) : [], 16 * pixel).map((d, k) => (
              <DimensionLabel key={`${i}-${k}`} dimension={d} pixel={pixel} text={formatLength(d.length, units)} onPick={() => onMeasure(d)} />
            )),
          )}
      </svg>

      <div className="absolute bottom-3 right-3 flex flex-col overflow-hidden rounded-lg border border-neutral-300 bg-white dark:border-neutral-600 dark:bg-neutral-800">
        {([['Zoom in', Plus, () => zoom(0.8)], ['Zoom out', Minus, () => zoom(1.25)], ['Fit', Maximize, () => setView(null)]] as const).map(([label, Icon, onClick]) => (
          <button key={label} type="button" aria-label={label} title={label} onClick={onClick} className="p-2.5 hover:bg-neutral-100 dark:hover:bg-neutral-700">
            <Icon size={17} />
          </button>
        ))}
      </div>
    </div>
  );
}
