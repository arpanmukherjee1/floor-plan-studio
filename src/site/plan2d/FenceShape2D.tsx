import { useMemo } from 'react';
import { Group, Line, Rect } from 'react-konva';
import { findMaterial } from '../../catalog/materials';
import { useCanvasColors } from '../../render2d/colors';
import { canDrag } from '../../render2d/dragging';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { FenceRun } from '../../types/model';
import { fenceLayout } from '../geometry/fence';
import { siteHandlers } from './dragMove';

const WIDTH: Record<FenceRun['style'], number> = { slat: 0.06, picket: 0.06, hedge: 0.48, wall: 0.2 };

/** Boundary run on the plan: a line of its real width with posts, or a leafy band for hedges. */
export function FenceShape2D({ fence, selected }: { fence: FenceRun; selected: boolean }) {
  const zoom = useViewStore((s) => s.twoD.zoom);
  const tool = useSelectionStore((s) => s.tool);
  const def = useProjectStore((s) => findMaterial(s.doc.materials, fence.materialId));
  const colors = useCanvasColors();
  const posts = useMemo(() => fenceLayout(fence.points).posts, [fence.points]);
  const handlers = siteHandlers({ type: 'fence', id: fence.id }, fence.points, (points) =>
    useProjectStore.getState().updateFence(fence.id, { points }),
  );
  const points = fence.points.flatMap((p) => [p.x, p.y]);
  const hedge = fence.style === 'hedge';
  const width = Math.max(WIDTH[fence.style], 2 / zoom);
  return (
    <Group {...handlers} draggable={canDrag(tool, selected)}>
      <Line points={points} stroke={selected ? colors.wallSelected : '#2f3a26'} strokeWidth={width + 2 / zoom} lineCap="square" hitStrokeWidth={14 / zoom} />
      <Line points={points} stroke={hedge ? '#4f7a3c' : (def?.flatColor ?? '#999')} strokeWidth={width} lineCap="square" listening={false} />
      {hedge && <Line points={points} stroke="#86ab68" strokeWidth={width * 0.7} dash={[0.02, 0.22]} lineCap="round" listening={false} />}
      {(fence.style === 'slat' || fence.style === 'picket') &&
        posts.map((p, i) => <Rect key={i} x={p.at.x} y={p.at.y} width={0.12} height={0.12} offsetX={0.06} offsetY={0.06} rotation={(p.angle * 180) / Math.PI} fill="#3a3a38" listening={false} />)}
    </Group>
  );
}
