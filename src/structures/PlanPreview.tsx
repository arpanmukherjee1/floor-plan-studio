import { useMemo } from 'react';
import { itemDims } from '../catalog/dims';
import { findMaterial } from '../catalog/materials';
import { getCatalogItem } from '../catalog/registry';
import type { Vec2 } from '../types/model';
import type { Layout } from './layout';
import { layoutExtent } from './place';

const ZONES: Partial<Record<string, string>> = { lawn: '#8fb06a', pitch: '#6f9f4c', pool: '#79c6d6', bed: '#7a6350' };
const path = (points: Vec2[], closed: boolean) => `M${points.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L')}${closed ? 'z' : ''}`;

/** A layout as it will be, seen from above. */
export function PlanPreview({ layout, className }: { layout: Layout; className?: string }) {
  const e = useMemo(() => layoutExtent(layout), [layout]);
  const [w, h] = [e.maxX - e.minX, e.maxY - e.minY];
  const m = Math.max(w, h) * 0.04;
  const [ground] = layout.storeys;
  const hair = { vectorEffect: 'non-scaling-stroke' as const, fill: 'none' };
  return (
    <svg data-testid="template-preview" viewBox={`${e.minX - m} ${e.minY - m} ${w + 2 * m} ${h + 2 * m}`} className={className} role="img" aria-label="Plan">
      {layout.zones.map((z, i) => <path key={i} d={path(z.boundary, true)} fill={ZONES[z.kind] ?? findMaterial([], z.materialId)?.flatColor ?? '#999'} />)}
      {ground && <path d={ground.walls.map((x) => path([x.start, x.end], false)).join('')} className="stroke-text" strokeWidth={2} {...hair} />}
      {layout.fences.map((f, i) => <path key={i} d={path(f.points, false)} className="stroke-muted" strokeWidth={0.8} strokeDasharray="3 2" {...hair} />)}
      {ground?.members.filter((x) => x.kind === 'step').map((x, i) => <path key={i} d={path([{ x: x.from.x, y: x.from.z }, { x: x.to.x, y: x.to.z }], false)} className="stroke-muted" strokeWidth={x.section.w * 0.8} opacity={0.6} fill="none" />)}
      {ground?.items.map((it, i) => {
        const def = getCatalogItem(it.id);
        if (!def || def.mount === 'ceiling') return null;
        const d = itemDims(def, it);
        return <rect key={i} x={-d.w / 2} y={-d.d / 2} width={d.w} height={d.d} transform={`translate(${it.x} ${it.y}) rotate(${(it.turn * 180) / Math.PI})`} className="fill-muted" opacity={0.55} />;
      })}
      {[...layout.markings, ...(ground?.markings ?? [])].map((x, i) =>
        x.filled ? <path key={i} d={path(x.points, true)} fill={x.color} opacity={0.9} /> : <path key={i} d={path(x.points, x.closed)} stroke={x.color} strokeWidth={1} {...hair} />,
      )}
      {ground?.members.filter((x) => x.kind === 'column').map((x, i) => <rect key={i} x={x.from.x - 0.3} y={x.from.z - 0.3} width={0.6} height={0.6} className="fill-text" />)}
    </svg>
  );
}
