import { Fragment } from 'react';
import { Circle } from 'react-konva';
import type Konva from 'konva';
import { mid } from '../../geometry/vec';
import { useCanvasColors } from '../../render2d/colors';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { Vec2 } from '../../types/model';
import { snapToGrid } from './dragMove';

/** Corner handles: drag to reshape, double-click to remove, small ones between corners add a corner. */
export function VertexHandles({ points, closed, onChange }: { points: Vec2[]; closed?: boolean; onChange: (points: Vec2[]) => void }) {
  const zoom = useViewStore((s) => s.twoD.zoom);
  const colors = useCanvasColors();
  const min = closed ? 3 : 2;

  const drag = (at: (p: Vec2) => Vec2[]) => ({
    draggable: true,
    onDragStart: () => useProjectStore.getState().beginHistoryGroup(),
    onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => {
      const p = snapToGrid(e.target.position());
      e.target.position(p);
      onChange(at(p));
    },
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true;
      useProjectStore.getState().endHistoryGroup();
    },
  });

  return (
    <>
      {points.map((p, i) => (
        <Circle
          key={i}
          x={p.x}
          y={p.y}
          radius={6 / zoom}
          fill={colors.handle}
          stroke={colors.handleStroke}
          strokeWidth={1.5 / zoom}
          {...drag((q) => points.map((o, k) => (k === i ? q : o)))}
          onDblClick={(e) => {
            e.cancelBubble = true;
            if (points.length > min) onChange(points.filter((_, k) => k !== i));
          }}
        />
      ))}
      {points.map((p, i) => {
        const next = points[i + 1] ?? (closed ? points[0] : null);
        if (!next) return <Fragment key={i} />;
        const m = mid(p, next);
        return (
          <Circle
            key={i}
            x={m.x}
            y={m.y}
            radius={4 / zoom}
            fill={colors.handleStroke}
            stroke={colors.handle}
            strokeWidth={1.5 / zoom}
            onClick={(e) => {
              e.cancelBubble = true;
              onChange([...points.slice(0, i + 1), snapToGrid(m), ...points.slice(i + 1)]);
            }}
          />
        );
      })}
    </>
  );
}
