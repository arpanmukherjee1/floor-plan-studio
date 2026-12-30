import type { jsPDF } from 'jspdf';
import type { Vec2 } from '../../types/model';
import type { SymbolMark } from '../../services/kinds';
import type { Rect } from './paper';
import { flattenPath } from './svgPath';

/** Drawing on a PDF page in mm: line weights, fills, hatches and text. */

export type Tone = string; // #rrggbb
export const INK = '#16181c';
export const GREY = '#7b8089';
export const PALE = '#b9bdc4';
export const ACCENT = '#a03010';

export interface Stroke {
  color?: Tone;
  /** mm */
  width?: number;
  dash?: number[];
}

export interface TextOptions {
  /** Height of capitals is about 0.7 of this, mm. */
  size?: number;
  color?: Tone;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'baseline';
  bold?: boolean;
  angle?: number; // degrees, counter-clockwise on paper
}

const PT = 72 / 25.4;
const rgb = (hex: Tone): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** The fonts built into PDF know Western European letters only. */
export const plain = (s: string): string =>
  s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/→/g, '->').replace(/…/g, '...')
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x00-\xff]/g, '?');

export class Pen {
  constructor(readonly doc: jsPDF) {}

  private stroke({ color = INK, width = 0.18, dash = [] }: Stroke): void {
    this.doc.setDrawColor(...rgb(color));
    this.doc.setLineWidth(width);
    this.doc.setLineDashPattern(dash, 0);
  }

  line(a: Vec2, b: Vec2, s: Stroke = {}): void {
    this.stroke(s);
    this.doc.line(a.x, a.y, b.x, b.y);
  }

  poly(points: Vec2[], s: Stroke | null, fill?: Tone, closed = true): void {
    if (points.length < 2) return;
    if (s) this.stroke(s);
    if (fill) this.doc.setFillColor(...rgb(fill));
    const steps = points.slice(1).map((p, i): [number, number] => [p.x - points[i].x, p.y - points[i].y]);
    this.doc.lines(steps, points[0].x, points[0].y, [1, 1], fill ? (s ? 'FD' : 'F') : 'S', closed);
  }

  path = (points: Vec2[], s: Stroke = {}): void => this.poly(points, s, undefined, false);

  /** Several outlines as one shape; inner ones become holes. */
  shape(loops: Vec2[][], s: Stroke | null, fill: Tone): void {
    const { doc } = this;
    if (s) this.stroke(s);
    doc.setFillColor(...rgb(fill));
    for (const loop of loops) {
      loop.forEach((p, i) => (i ? doc.lineTo(p.x, p.y) : doc.moveTo(p.x, p.y)));
      doc.close();
    }
    if (s) doc.fillStrokeEvenOdd();
    else doc.fillEvenOdd();
  }

  rect(r: Rect, s: Stroke | null, fill?: Tone): void {
    if (s) this.stroke(s);
    if (fill) this.doc.setFillColor(...rgb(fill));
    this.doc.rect(r.x, r.y, r.w, r.h, fill ? (s ? 'FD' : 'F') : 'S');
  }

  circle(c: Vec2, r: number, s: Stroke | null, fill?: Tone): void {
    if (s) this.stroke(s);
    if (fill) this.doc.setFillColor(...rgb(fill));
    this.doc.circle(c.x, c.y, r, fill ? (s ? 'FD' : 'F') : 'S');
  }

  text(text: string, at: Vec2, o: TextOptions = {}): void {
    const { size = 2.5, color = INK, align = 'left', valign = 'baseline', bold, angle = 0 } = o;
    const { doc } = this;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size * PT);
    doc.setTextColor(...rgb(color));
    const s = plain(text);
    // jsPDF turns aligned text about the wrong point, so the start is worked out here
    const w = doc.getTextWidth(s);
    const back = align === 'center' ? w / 2 : align === 'right' ? w : 0;
    const down = valign === 'middle' ? size * 0.35 : valign === 'top' ? size * 0.74 : 0;
    const a = (angle * Math.PI) / 180;
    doc.text(s, at.x - back * Math.cos(a) + down * Math.sin(a), at.y + back * Math.sin(a) + down * Math.cos(a), { angle });
  }

  width(text: string, size = 2.5, bold = false): number {
    this.doc.setFont('helvetica', bold ? 'bold' : 'normal');
    this.doc.setFontSize(size * PT);
    return this.doc.getTextWidth(plain(text));
  }

  /** Breaks a text into lines of at most `w` mm. */
  wrap(text: string, w: number, size = 2.5, bold = false): string[] {
    this.doc.setFont('helvetica', bold ? 'bold' : 'normal');
    this.doc.setFontSize(size * PT);
    return this.doc.splitTextToSize(plain(text), w) as string[];
  }

  /** Text block; returns the y below it. */
  block(text: string, x: number, y: number, w: number, o: TextOptions & { leading?: number } = {}): number {
    const size = o.size ?? 2.5;
    const step = size * (o.leading ?? 1.35);
    for (const l of this.wrap(text, w, size, o.bold)) {
      this.text(l, { x, y: y + size * 0.74 }, o);
      y += step;
    }
    return y;
  }

  /** Everything drawn in `fn` is cut off at the outline. */
  clip(outline: Vec2[], fn: () => void): void {
    const { doc } = this;
    doc.saveGraphicsState();
    outline.forEach((p, i) => (i ? doc.lineTo(p.x, p.y) : doc.moveTo(p.x, p.y)));
    doc.close();
    doc.clip();
    doc.discardPath();
    fn();
    doc.restoreGraphicsState();
  }

  clipRect(r: Rect, fn: () => void): void {
    this.clip([{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }], fn);
  }

  /** Parallel lines inside an outline. */
  hatch(outline: Vec2[], gap: number, angle: number, s: Stroke = {}): void {
    const xs = outline.map((p) => p.x);
    const ys = outline.map((p) => p.y);
    const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    const r = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
    const a = (angle * Math.PI) / 180;
    const [dx, dy] = [Math.cos(a), -Math.sin(a)];
    this.clip(outline, () => {
      for (let t = -r; t <= r; t += gap) {
        const p = { x: c.x - dy * t, y: c.y + dx * t };
        this.line({ x: p.x - dx * r, y: p.y - dy * r }, { x: p.x + dx * r, y: p.y + dy * r }, { width: 0.1, color: GREY, ...s });
      }
    });
  }

  /** Symbol marks given in units of `k` mm, turned like a plan rotation. */
  marks(marks: SymbolMark[], at: Vec2, rotation: number, k: number, s: Stroke, fill?: Tone): void {
    const [c, n] = [Math.cos(rotation), Math.sin(rotation)];
    for (const m of marks)
      for (const l of flattenPath(m.d)) {
        const pts = l.points.map((p) => ({ x: at.x + (p.x * c - p.y * n) * k, y: at.y + (p.x * n + p.y * c) * k }));
        this.poly(pts, s, m.fill ? (fill ?? s.color ?? INK) : undefined, l.closed);
      }
  }

  arrow(from: Vec2, to: Vec2, s: Stroke = {}, size = 1.6): void {
    this.line(from, to, s);
    const a = Math.atan2(to.y - from.y, to.x - from.x);
    const wing = (d: number) => ({ x: to.x - size * Math.cos(a + d), y: to.y - size * Math.sin(a + d) });
    this.poly([to, wing(0.3), wing(-0.3)], null, s.color ?? INK);
  }
}
