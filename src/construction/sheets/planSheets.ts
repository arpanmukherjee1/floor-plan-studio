import type { Bounds } from '../../site/geometry/polygon';
import { fitDrawing, type View } from '../kit/paper';
import { GREY } from '../kit/pen';
import type { Sheet, SheetDef } from '../kit/sheet';
import type { SetOptions } from '../options';

export const sizeOf = (b: Bounds): { w: number; h: number } => ({ w: Math.max(1, b.maxX - b.minX), h: Math.max(1, b.maxY - b.minY) });

/**
 * A plan at true scale. Grows the sheet when a fixed scale doesn't fit, and cuts the plan over several sheets, with an overlap
 * and match lines, when even the largest is too small.
 */
export function planSheets(
  options: SetOptions, d: { number: string; title: string; box: Bounds; /** mm kept free round the plan */ room: number; coarsest?: number },
  draw: (s: Sheet, v: View) => void,
): SheetDef[] {
  const fit = fitDrawing(sizeOf(d.box), d.room, options.paper, options.scale, d.coarsest ?? 100);
  const parts = fit.cols * fit.rows;
  return Array.from({ length: parts }, (_, i) => ({
    number: parts > 1 ? `${d.number}.${i + 1}` : d.number,
    title: parts > 1 ? `${d.title}, part ${i + 1} of ${parts}` : d.title,
    paper: fit.paper, scale: fit.scale, north: true,
    draw: (s) => {
      if (parts === 1) return draw(s, s.view(d.box));
      const [col, row] = [i % fit.cols, Math.floor(i / fit.cols)];
      const w = (d.box.maxX - d.box.minX) / fit.cols;
      const h = (d.box.maxY - d.box.minY) / fit.rows;
      const part = { minX: d.box.minX + col * w, maxX: d.box.minX + (col + 1) * w, minY: d.box.minY + row * h, maxY: d.box.minY + (row + 1) * h };
      const v = s.view(part);
      s.pen.clipRect(s.area, () => draw(s, v));
      const [p, q] = [v.xy(part.minX, part.minY), v.xy(part.maxX, part.maxY)];
      const match = { width: 0.5, color: GREY, dash: [8, 2, 2, 2] };
      if (col) s.pen.line({ x: p.x, y: s.area.y }, { x: p.x, y: s.area.y + s.area.h }, match);
      if (col < fit.cols - 1) s.pen.line({ x: q.x, y: s.area.y }, { x: q.x, y: s.area.y + s.area.h }, match);
      if (row) s.pen.line({ x: s.area.x, y: p.y }, { x: s.area.x + s.area.w, y: p.y }, match);
      if (row < fit.rows - 1) s.pen.line({ x: s.area.x, y: q.y }, { x: s.area.x + s.area.w, y: q.y }, match);
      s.use({ name: 'Match line: continues on the next part', line: match });
    },
  }));
}
