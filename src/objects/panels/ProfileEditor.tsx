import { useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { CustomPart } from '../../types/model';
import { useProjectStore } from '../../state/projectStore';
import { decodeProfile, encodeProfile, smoothProfile, type ProfilePoint } from '../geometry/profile';
import { patchPart } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';
import { IconButton, Segmented } from './controls';

const W = 320, H = 300, PAD = 26;

/**
 * Outline of a turned (radius/height) or extruded (front view) part.
 * Drag points, click the line to add one; the buttons act on the last point touched.
 */
export function ProfileEditor({ part }: { part: CustomPart }) {
  const svg = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const dragging = useRef(false);
  const turned = part.shape === 'lathe';
  const points = decodeProfile(part.profile ?? []);
  const closed = !turned;

  // same scale on both axes, so the drawing has the part's real proportions
  const w = turned ? part.size.x / 2 : part.size.x, h = part.size.y;
  const k = Math.min((W - 2 * PAD) / (turned ? w * 2 : w), (H - 2 * PAD) / h);
  const x0 = turned ? W / 2 : (W - w * k) / 2, y0 = (H + h * k) / 2;
  const sx = (x: number) => x0 + x * w * k, sy = (y: number) => y0 - y * h * k;
  const save = (next: ProfilePoint[]) => patchPart(part.id, { profile: encodeProfile(next) });
  const at = (e: React.PointerEvent | React.MouseEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const clamp = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
    return { x: clamp((((e.clientX - r.left) / r.width) * W - x0) / (w * k)), y: clamp((y0 - ((e.clientY - r.top) / r.height) * H) / (h * k)) };
  };
  const path = (mirror: boolean) =>
    smoothProfile(part.profile ?? [], part.subdivision, closed)
      .map((p, i) => `${i ? 'L' : 'M'}${mirror ? 2 * x0 - sx(p.x) : sx(p.x)} ${sy(p.y)}`)
      .join('') + (closed ? 'Z' : '');

  const addAt = (e: React.MouseEvent) => {
    const p = at(e);
    let best = 0, near = Infinity;
    const n = points.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = points[i], b = points[(i + 1) % n];
      const ax = sx(a.x), ay = sy(a.y), dx = sx(b.x) - ax, dy = sy(b.y) - ay;
      const t = Math.max(0, Math.min(1, ((sx(p.x) - ax) * dx + (sy(p.y) - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + dx * t - sx(p.x), ay + dy * t - sy(p.y));
      if (d < near) [best, near] = [i, d];
    }
    save([...points.slice(0, best + 1), { ...p, corner: false }, ...points.slice(best + 1)]);
    setActive(best + 1);
  };
  const current = active !== null ? points[active] : undefined;
  const least = closed ? 3 : 2;

  return (
    <div data-testid="profile-editor" data-ui-overlay className="absolute bottom-3 left-3 rounded-lg border border-neutral-200 bg-white/95 shadow-lg dark:border-neutral-700 dark:bg-neutral-800/95">
      <div className="flex h-9 items-center gap-1 px-3 text-xs">
        <span className="mr-auto font-semibold">{turned ? 'Profile' : 'Outline'}</span>
        {current && (
          <>
            <Segmented
              testid="profile-kind"
              value={current.corner ? 'corner' : 'curve'}
              options={[{ value: 'curve', label: 'Curve' }, { value: 'corner', label: 'Corner' }]}
              onChange={(v) => save(points.map((p, i) => (i === active ? { ...p, corner: v === 'corner' } : p)))}
            />
            <IconButton label="Delete point" testid="profile-delete" disabled={points.length <= least} onClick={() => { save(points.filter((_, i) => i !== active)); setActive(null); }}><Trash2 size={13} /></IconButton>
          </>
        )}
        <IconButton label="Close" onClick={() => useStudioStore.getState().setScope('parts')}><X size={14} /></IconButton>
      </div>
      <svg
        ref={svg}
        width={W}
        height={H}
        className="touch-none select-none"
        onPointerMove={(e) => dragging.current && active !== null && save(points.map((p, i) => (i === active ? { ...p, ...at(e) } : p)))}
        onPointerUp={() => {
          if (dragging.current) useProjectStore.getState().endHistoryGroup();
          dragging.current = false;
        }}
      >
        <line x1={0} x2={W} y1={y0} y2={y0} className="stroke-neutral-300 dark:stroke-neutral-600" />
        {turned && <line x1={x0} x2={x0} y1={0} y2={H} strokeDasharray="4 4" className="stroke-neutral-300 dark:stroke-neutral-600" />}
        {turned && <path d={path(true)} fill="none" className="stroke-neutral-300 dark:stroke-neutral-600" />}
        <path d={path(false)} strokeWidth={2} fill={closed ? 'rgba(14,165,233,.1)' : 'none'} className="stroke-sky-500" />
        <path data-testid="profile-line" d={path(false)} strokeWidth={14} stroke="transparent" fill="none" className="cursor-copy" onClick={addAt} />
        {points.map((p, i) => {
          const common = {
            'data-testid': 'profile-point',
            className: `cursor-move stroke-sky-500 ${i === active ? 'fill-sky-500' : 'fill-white dark:fill-neutral-900'}`,
            strokeWidth: 2,
            onPointerDown: (e: React.PointerEvent) => {
              svg.current!.setPointerCapture(e.pointerId);
              useProjectStore.getState().beginHistoryGroup();
              dragging.current = true;
              setActive(i);
            },
          };
          return p.corner
            ? <rect key={i} {...common} x={sx(p.x) - 5} y={sy(p.y) - 5} width={10} height={10} />
            : <circle key={i} {...common} cx={sx(p.x)} cy={sy(p.y)} r={5.5} />;
        })}
      </svg>
    </div>
  );
}
