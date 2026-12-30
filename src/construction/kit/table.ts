import { GREY, PALE } from './pen';
import type { Sheet } from './sheet';

export interface Column {
  head: string;
  /** Share of the width. */
  w: number;
  align?: 'left' | 'right';
}

/** A ruled table; long texts wrap. Returns the y below it. */
export function table(s: Sheet, x: number, y: number, w: number, columns: Column[], rows: string[][], size = 2.4): number {
  const { pen } = s;
  const total = columns.reduce((t, c) => t + c.w, 0);
  let at = x;
  const cells = columns.map((c) => {
    const cw = (c.w / total) * w;
    at += cw;
    return { ...c, x: at - cw, w: cw };
  });
  const text = (t: string, c: (typeof cells)[0], ty: number, bold = false, color?: string) =>
    pen.text(t, { x: c.align === 'right' ? c.x + c.w - 2 : c.x + 0.6, y: ty }, { size, bold, color, align: c.align });
  cells.forEach((c) => text(c.head, c, y + size, true, GREY));
  y += size * 1.6;
  pen.line({ x, y }, { x: x + w, y }, { width: 0.35 });
  for (const r of rows) {
    const wrapped = cells.map((c, i) => pen.wrap(r[i] ?? '', c.w - 2.4, size));
    const n = Math.max(1, ...wrapped.map((l) => l.length));
    wrapped.forEach((ls, i) => ls.forEach((l, k) => text(l, cells[i], y + size * (1.25 + k * 1.25))));
    y += size * (0.75 + n * 1.25);
    pen.line({ x, y }, { x: x + w, y }, { width: 0.08, color: PALE });
  }
  return y;
}
