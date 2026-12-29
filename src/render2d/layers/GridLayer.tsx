import { Shape } from 'react-konva';
import type Konva from 'konva';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import { screenToWorld } from '../coords';
import { useCanvasColors } from '../colors';

/** Infinite grid + origin axes, drawn in world coordinates via a single Shape (perf). */
export function GridLayer({ width, height }: { width: number; height: number }) {
  const view = useViewStore((s) => s.twoD);
  const gridSize = useProjectStore((s) => s.settings.gridSize);
  const colors = useCanvasColors();

  const sceneFunc = (ctx: Konva.Context) => {
    const tl = screenToWorld({ x: 0, y: 0 }, view);
    const br = screenToWorld({ x: width, y: height }, view);
    const lw = 1 / view.zoom;

    const drawLines = (step: number, color: string) => {
      const stepPx = step * view.zoom;
      if (stepPx < 6) return; // too dense to be useful
      ctx.beginPath();
      ctx.lineWidth = lw;
      ctx.strokeStyle = color;
      const sx = Math.floor(tl.x / step) * step;
      const ex = Math.ceil(br.x / step) * step;
      const sy = Math.floor(tl.y / step) * step;
      const ey = Math.ceil(br.y / step) * step;
      for (let x = sx; x <= ex; x += step) {
        ctx.moveTo(x, tl.y);
        ctx.lineTo(x, br.y);
      }
      for (let y = sy; y <= ey; y += step) {
        ctx.moveTo(tl.x, y);
        ctx.lineTo(br.x, y);
      }
      ctx.stroke();
    };

    drawLines(gridSize, colors.grid);
    drawLines(gridSize * 5, colors.gridMajor);

    // origin axes
    ctx.lineWidth = lw * 1.5;
    ctx.beginPath();
    ctx.strokeStyle = colors.axisY;
    ctx.moveTo(0, tl.y);
    ctx.lineTo(0, br.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = colors.axisX;
    ctx.moveTo(tl.x, 0);
    ctx.lineTo(br.x, 0);
    ctx.stroke();
  };

  return <Shape sceneFunc={sceneFunc} listening={false} perfectDrawEnabled={false} />;
}
