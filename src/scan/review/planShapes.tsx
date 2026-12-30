import type { PointerEvent } from 'react';
import { dist, lerp, normalize, sub } from '../../geometry/vec';
import { itemName } from '../convert/furnitureMatch';
import type { DraftItem, DraftOpening, DraftWall } from '../types';
import type { Dimension } from './draftOps';

/** SVG drawings of single detected things. `pixel` is one screen pixel in metres. */

interface ShapeProps {
  pixel: number;
  selected: boolean;
  onPointerDown: (e: PointerEvent) => void;
}

const DEG = 180 / Math.PI;

export function DraftItemShape({ item, pixel, selected, onPointerDown }: ShapeProps & { item: DraftItem }) {
  const { center, size, rotation, include } = item;
  const name = itemName(item.catalogItemId);
  const turned = Math.abs(Math.cos(rotation)) < 0.5;
  const [across, down] = turned ? [size.d, size.w] : [size.w, size.d];
  const needed = (name.length * 6.6 + 8) * pixel;
  const nameTurn = across > needed ? 0 : down > needed ? -90 : null; // no room: leave it out
  return (
    <g
      data-testid="draft-item"
      data-item={item.catalogItemId}
      className="cursor-move"
      opacity={include ? 1 : 0.55}
      transform={`translate(${center.x} ${center.y})`}
      onPointerDown={onPointerDown}
    >
      <g transform={`rotate(${rotation * DEG})`}>
        <rect
          x={-size.w / 2}
          y={-size.d / 2}
          width={size.w}
          height={size.d}
          rx={0.04}
          strokeWidth={(selected ? 3 : 1.5) * pixel}
          strokeDasharray={include ? undefined : `${6 * pixel} ${5 * pixel}`}
          className={`${selected ? 'stroke-sky-500' : 'stroke-violet-700 dark:stroke-violet-300'} ${include ? 'fill-violet-200/75 dark:fill-violet-900/75' : 'fill-transparent'}`}
        />
        {/* bar along the front */}
        <line x1={-size.w * 0.3} x2={size.w * 0.3} y1={size.d / 2 - 0.05} y2={size.d / 2 - 0.05} strokeWidth={3 * pixel} strokeLinecap="round" className="stroke-violet-700 dark:stroke-violet-300" />
      </g>
      {nameTurn !== null && Math.min(across, down) > 14 * pixel && (
        <text textAnchor="middle" dominantBaseline="central" fontSize={12 * pixel} transform={`rotate(${nameTurn})`} className="pointer-events-none fill-violet-950 font-medium dark:fill-violet-50">
          {name}
        </text>
      )}
    </g>
  );
}

export function DraftOpeningShape({ opening: o, wall, pixel, selected, onPointerDown }: ShapeProps & { opening: DraftOpening; wall: DraftWall }) {
  const at = lerp(wall.start, wall.end, o.offset / Math.max(0.01, dist(wall.start, wall.end)));
  const dir = normalize(sub(wall.end, wall.start));
  const t = wall.thickness;
  const w = o.width;
  const line = selected ? 'stroke-sky-500' : 'stroke-teal-600 dark:stroke-teal-400';
  return (
    <g
      data-testid="draft-opening"
      data-kind={o.kind}
      className="cursor-move"
      opacity={o.include ? 1 : 0.5}
      transform={`translate(${at.x} ${at.y}) rotate(${Math.atan2(dir.y, dir.x) * DEG})`}
      strokeWidth={(selected ? 3 : 2) * pixel}
      strokeDasharray={o.include ? undefined : `${4 * pixel} ${4 * pixel}`}
      onPointerDown={onPointerDown}
    >
      <rect x={-w / 2} y={-t / 2 - pixel} width={w} height={t + 2 * pixel} className={`${o.include ? 'fill-white dark:fill-neutral-900' : 'fill-transparent'} ${line}`} />
      {o.kind === 'window' && <line x1={-w / 2} x2={w / 2} y1={0} y2={0} className={line} />}
      {o.kind === 'door' && <path d={`M ${-w / 2} ${t / 2} V ${t / 2 + w} A ${w} ${w} 0 0 0 ${w / 2} ${t / 2}`} fill="none" transform={`scale(${o.flipHinge ? -1 : 1} ${o.flipFacing ? -1 : 1})`} className={line} />}
      <rect x={-w / 2} y={-Math.max(t, 22 * pixel) / 2} width={w} height={Math.max(t, 22 * pixel)} fill="transparent" stroke="none" />
    </g>
  );
}

/** Length along the inside of a room. Tapping it lets the user enter the real measurement. */
export function DimensionLabel({ dimension: { at, dir }, pixel, text, onPick }: { dimension: Dimension; pixel: number; text: string; onPick: () => void }) {
  let angle = Math.atan2(dir.y, dir.x) * DEG;
  if (angle > 90.1 || angle <= -89.9) angle += 180;
  const width = (text.length * 7.2 + 14) * pixel;
  return (
    <g
      role="button"
      aria-label={`Set the real length of this side, now ${text}`}
      data-testid="scan-dimension"
      className="cursor-pointer"
      transform={`translate(${at.x} ${at.y}) rotate(${angle})`}
      onPointerDown={(e) => {
        e.stopPropagation();
        onPick();
      }}
    >
      <rect x={-width / 2} y={-10 * pixel} width={width} height={20 * pixel} rx={5 * pixel} strokeWidth={pixel} className="fill-white stroke-neutral-300 dark:fill-neutral-800 dark:stroke-neutral-600" />
      <text textAnchor="middle" dominantBaseline="central" fontSize={12.5 * pixel} className="fill-neutral-900 font-semibold tabular-nums dark:fill-neutral-100">
        {text}
      </text>
    </g>
  );
}
