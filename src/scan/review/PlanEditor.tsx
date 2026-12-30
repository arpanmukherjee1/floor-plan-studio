import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Maximize, Minus, Plus } from 'lucide-react';
import { formatLength } from '../../geometry/units';
import { dist, dot, normalize, perp, sub } from '../../geometry/vec';
import { wallConnections, wallQuad } from '../../geometry/walls';
import type { Units, Vec2 } from '../../types/model';
import { insidePolygon } from '../convert/furniture';
import { scanToPlanPoint } from '../scanToPlan';
import type { PlanDraft } from '../types';
import { DraftItemShape, DraftOpeningShape, DimensionLabel } from './planShapes';
import { dragOpening, draftRooms, draftToWalls, moveWall, moveWallEnd, patchItem, roomDimensions, snapToDraft, type Dimension } from './draftOps';
import { useDraftEditing } from './editing';

/** A picture of the scan or the drawing with everything that was detected drawn on top. Drag to correct, tap to select. */

export type Selection = { type: 'wall' | 'opening' | 'item'; id: string } | null;
export interface Layers {
  scan: boolean;
  walls: boolean;
  openings: boolean;
  items: boolean;
  path: boolean;
}

/** The picture underneath and the area it covers, in metres before the draft's placement. */
export interface PlanPicture {
  href: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Props {
  draft: PlanDraft;
  /** Where the phone went, (x, z) in scan space. */
  path?: [number, number][];
  picture: PlanPicture | null;
  layers: Layers;
  scanOpacity: number;
  units: Units;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onMeasure: (d: Dimension) => void;
  /** Names to write in the rooms. */
  nameOf?: (outline: Vec2[]) => string | undefined;
  /** Drag draws a line instead of moving things: `wall` snaps to other walls, `ruler` does not. */
  draw?: 'wall' | 'ruler' | null;
  onDraw?: (from: Vec2, to: Vec2) => void;
  /** Widest view, metres. */
  farthest?: number;
}

interface View {
  x: number;
  y: number;
  /** Visible width in metres. */
  width: number;
}

interface Drag {
  target: Selection;
  /** Pulling one end of the selected wall. */
  end?: 'start' | 'end';
  from: Vec2;
  view: View;
  start: PlanDraft;
  moved: boolean;
}

const NO_PATH: [number, number][] = [];

export function PlanEditor({ draft, path: walked = NO_PATH, picture, layers, scanOpacity, units, selection, onSelect, onMeasure, nameOf, draw = null, onDraw, farthest = 60 }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 1, h: 1 });
  const drag = useRef<Drag | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);
  const { edit, markStep } = useDraftEditing();
  const [line, setLine] = useState<{ from: Vec2; to: Vec2 } | null>(null);

  const walls = useMemo(() => draftToWalls(draft), [draft]);
  const quads = useMemo(() => {
    const links = wallConnections(walls);
    return new Map(walls.map((w) => [w.id, wallQuad(w, links.get(w.id)!)]));
  }, [walls]);
  const rooms = useMemo(() => draftRooms(draft), [draft]);
  const path = useMemo(() => walked.map(([x, z]) => scanToPlanPoint([x, 0, z], draft.placement)), [walked, draft.placement]);

  const fit = (): View => {
    const pts = draft.walls.flatMap((w) => [w.start, w.end]);
    if (!pts.length && picture) {
      const { offset, scale } = draft.placement;
      pts.push({ x: picture.x * scale + offset.x, y: picture.y * scale + offset.z }, { x: (picture.x + picture.width) * scale + offset.x, y: (picture.y + picture.height) * scale + offset.z });
    }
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
    const width = Math.min(farthest, Math.max(1.5, v.width * k));
    const f = width / v.width;
    setView({ x: at.x - (at.x - v.x) * f, y: at.y - (at.y - v.y) * f, width });
  };

  const reach = 14 * pixel;
  const lineTo = (from: Vec2, at: Vec2) => (draw === 'wall' ? snapToDraft(draft, at, reach, from) : straight(from, at));

  const press = (e: ReactPointerEvent, target: Selection, end?: 'start' | 'end') => {
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch.current = 0;
    drag.current = fingers.current.size > 1 ? null : { target, end, from: toPlan(e), view: v, start: draft, moved: false };
    setLine(null);
    if (draw && drag.current) {
      const from = draw === 'wall' ? snapToDraft(draft, toPlan(e), reach) : toPlan(e);
      drag.current = { ...drag.current, target: null, end: undefined, from };
      setLine({ from, to: from });
    }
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
    if (draw) return setLine({ from: d.from, to: lineTo(d.from, at) });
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
    else if (d.end) edit(() => moveWallEnd(start, target.id, d.end!, snapToDraft(start, at, reach, start.walls.find((x) => x.id === target.id)![d.end === 'start' ? 'end' : 'start'], target.id)), { step: false });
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
    if (draw && drag.current) {
      const to = lineTo(drag.current.from, toPlan(e));
      if (e.type === 'pointerup' && dist(drag.current.from, to) > 12 * pixel) {
        setView(v); // a new wall must not make the plan jump
        onDraw?.(drag.current.from, to);
      }
      setLine(null);
    } else if (drag.current && !drag.current.moved) onSelect(drag.current.target);
    drag.current = null;
  };

  const isSelected = (type: NonNullable<Selection>['type'], id: string) => selection?.type === type && selection.id === id;

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svg}
        data-testid="scan-plan"
        viewBox={`${v.x} ${v.y} ${v.width} ${(v.width * size.h) / size.w}`}
        className={`h-full w-full touch-none select-none bg-neutral-200/70 dark:bg-neutral-950 ${draw ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
        onPointerDown={(e) => press(e, null)}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onWheel={(e) => zoom(Math.exp(e.deltaY * 0.001), toPlan(e))}
      >
        {layers.scan && picture && (
          <image
            href={picture.href}
            opacity={scanOpacity}
            x={picture.x * draft.placement.scale + draft.placement.offset.x}
            y={picture.y * draft.placement.scale + draft.placement.offset.z}
            width={picture.width * draft.placement.scale}
            height={picture.height * draft.placement.scale}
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

        {nameOf &&
          rooms.map((r, i) => {
            const name = nameOf(r.boundary);
            const at = labelSpot(r.inner);
            return (
              name && (
                <text key={i} x={at.x} y={at.y} textAnchor="middle" dominantBaseline="central" fontSize={13 * pixel} strokeWidth={4 * pixel} paintOrder="stroke" className="pointer-events-none fill-sky-900 stroke-white/85 font-semibold dark:fill-sky-100 dark:stroke-neutral-950/85">
                  {name}
                </text>
              )
            );
          })}

        {selection?.type === 'wall' &&
          !draw &&
          (['start', 'end'] as const).map((end) => {
            const p = draft.walls.find((w) => w.id === selection.id)?.[end];
            return (
              p && (
                <g key={end} data-testid={`wall-${end}`} className="cursor-crosshair" onPointerDown={(e) => press(e, selection, end)}>
                  <circle cx={p.x} cy={p.y} r={16 * pixel} fill="transparent" />
                  <circle cx={p.x} cy={p.y} r={6.5 * pixel} strokeWidth={2.5 * pixel} className="fill-white stroke-sky-600" />
                </g>
              )
            );
          })}

        {line && dist(line.from, line.to) > pixel && (
          <g className="pointer-events-none">
            <line x1={line.from.x} y1={line.from.y} x2={line.to.x} y2={line.to.y} strokeWidth={3 * pixel} strokeLinecap="round" className={draw === 'ruler' ? 'stroke-rose-600' : 'stroke-sky-600'} />
            {[line.from, line.to].map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={5 * pixel} className={draw === 'ruler' ? 'fill-rose-600' : 'fill-sky-600'} />
            ))}
          </g>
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

/** Level or upright when nearly so. */
function straight(from: Vec2, to: Vec2): Vec2 {
  if (Math.abs(to.y - from.y) < Math.abs(to.x - from.x) * 0.06) return { x: to.x, y: from.y };
  if (Math.abs(to.x - from.x) < Math.abs(to.y - from.y) * 0.06) return { x: from.x, y: to.y };
  return to;
}

/** Middle of a room, moved into it when an L shape leaves the middle outside. */
function labelSpot(outline: Vec2[]): Vec2 {
  const middle = { x: outline.reduce((s, p) => s + p.x, 0) / outline.length, y: outline.reduce((s, p) => s + p.y, 0) / outline.length };
  if (outline.length <= 4 || insidePolygon(middle, outline)) return middle;
  const mids = outline.map((p, i) => ({ x: (p.x + outline[(i + 2) % outline.length].x) / 2, y: (p.y + outline[(i + 2) % outline.length].y) / 2 }));
  return mids.find((p) => insidePolygon(p, outline)) ?? middle;
}
