import type { Vec2 } from '../../types/model';
import type { DrawingModel } from '../model';
import type { SymbolMark } from '../../services/kinds';
import { COLUMN, Labels, MARGIN, drawingArea, paperOf, View, type PaperId, type Rect } from './paper';
import { ACCENT, GREY, INK, PALE, type Pen, type Stroke } from './pen';

/** One drawing of the set: what the index needs to know, and how to draw it. */
export interface SheetDef {
  number: string;
  title: string;
  paper: PaperId;
  /** 1:n, or unset for schedules. */
  scale?: number;
  /** Shows plan directions, so the title block carries a north arrow. */
  north?: boolean;
  draw: (s: Sheet) => void;
}

export interface LegendEntry {
  name: string;
  symbol?: SymbolMark[];
  line?: Stroke;
  fill?: string;
  color?: string;
}

export const DISCLAIMER = 'Generated draft - to be checked and signed by a qualified engineer/architect before building';

export class Sheet {
  readonly area: Rect;
  readonly labels = new Labels();
  readonly notes: string[] = [];
  private legend = new Map<string, LegendEntry>();

  constructor(readonly pen: Pen, readonly model: DrawingModel, readonly def: SheetDef, private index: { at: number; of: number }) {
    this.area = drawingArea(def.paper);
  }

  note(...texts: string[]): void {
    this.notes.push(...texts);
  }

  /** Only what is really on the sheet gets into the legend. */
  use(entry: LegendEntry): void {
    if (!this.legend.has(entry.name)) this.legend.set(entry.name, entry);
  }

  /** Centres a drawing of this size (m) in the area, or in a part of it. */
  view(box: { minX: number; minY: number; maxX: number; maxY: number }, scale = this.def.scale!, area: Rect = this.area): View {
    const k = 1000 / scale;
    return new View(scale, area.x + area.w / 2 - ((box.minX + box.maxX) / 2) * k, area.y + area.h / 2 - ((box.minY + box.maxY) / 2) * k);
  }

  /** Text that finds its own free place near `at`. `leader` draws a line to it when it had to move away. */
  label(text: string, at: Vec2, o: { size?: number; color?: string; near?: Vec2[]; bold?: boolean; leader?: boolean; reach?: number; box?: boolean } = {}): boolean {
    const size = o.size ?? 2;
    const lines = text.split('\n');
    const w = Math.max(...lines.map((l) => this.pen.width(l, size, o.bold))) + (o.box ? 1.6 : 0.4);
    const h = lines.length * size * 1.2 + (o.box ? 0.8 : 0);
    const r = this.labels.place(at, w, h, o.near ?? [{ x: 0, y: 0 }], this.area, o.reach);
    if (!r) return false;
    const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    const gap = Math.max(Math.abs(c.x - at.x) - r.w / 2, Math.abs(c.y - at.y) - r.h / 2);
    if (o.leader && gap > 1.2) {
      const to = { x: Math.min(r.x + r.w, Math.max(r.x, at.x)), y: Math.min(r.y + r.h, Math.max(r.y, at.y)) };
      this.pen.line(at, to, { width: 0.1, color: o.color ?? GREY });
    }
    if (o.box) this.pen.rect(r, { width: 0.13, color: o.color ?? INK }, '#ffffff');
    lines.forEach((l, i) => this.pen.text(l, { x: c.x, y: r.y + (o.box ? 0.4 : 0) + size * 1.2 * (i + 0.5) }, { size, color: o.color, bold: o.bold, align: 'center', valign: 'middle' }));
    return true;
  }

  /** Name and scale under one of several drawings on a sheet. */
  caption(text: string, x: number, y: number, scale?: number): void {
    const { pen } = this;
    pen.text(text, { x, y }, { size: 3.4, bold: true });
    const w = Math.max(pen.width(text, 3.4, true), 30);
    pen.line({ x, y: y + 1.2 }, { x: x + w, y: y + 1.2 }, { width: 0.35 });
    if (scale) pen.text(`Scale 1:${scale}`, { x, y: y + 4.6 }, { size: 2.3, color: GREY });
    this.labels.block({ x, y: y - 4, w: w + 2, h: 10 });
  }

  draw(): void {
    const p = paperOf(this.def.paper);
    this.pen.rect({ x: MARGIN / 2, y: MARGIN / 2, w: p.w - MARGIN, h: p.h - MARGIN }, { width: 0.5 });
    this.def.draw(this);
    this.column(p.w - MARGIN - COLUMN + 3, p.h);
  }

  private column(x: number, h: number): void {
    const { pen, model, def } = this;
    const w = COLUMN - 3;
    pen.line({ x: x - 3, y: MARGIN / 2 }, { x: x - 3, y: h - MARGIN / 2 }, { width: 0.35 });
    const block = 100;
    let y = MARGIN;
    const bottom = h - MARGIN - block;
    if (this.notes.length) {
      pen.text('Notes', { x, y: y + 3 }, { size: 3, bold: true });
      y += 5;
      this.notes.forEach((n, i) => {
        if (y > bottom - 8) return;
        pen.text(`${i + 1}`, { x, y: y + 1.7 }, { size: 2.1, color: GREY });
        y = pen.block(n, x + 4, y, w - 4, { size: 2.1 }) + 0.7;
      });
      y += 3;
    }
    const entries = [...this.legend.values()];
    if (entries.length) {
      const row = Math.max(3.4, Math.min(6.2, (bottom - y - 7) / entries.length));
      pen.text('Legend', { x, y: y + 3 }, { size: 3, bold: true });
      y += 6;
      const k = Math.min(1, row / 6.2);
      for (const e of entries) {
        const m = y + row / 2;
        if (e.fill) pen.rect({ x: x + 1, y: m - row * 0.3, w: 9, h: row * 0.6 }, { width: 0.1 }, e.fill);
        if (e.line) pen.line({ x: x + 1, y: m }, { x: x + 10, y: m }, e.line);
        if (e.symbol) pen.marks(e.symbol, { x: x + 5.5, y: m - (/M-?[\d.]+ 0h/.test(e.symbol[0].d) || e.symbol[0].d.startsWith('M0 0L') ? 1.1 * k : 0) }, 0, 0.85 * k, { width: 0.18, color: e.color ?? INK });
        const lines = pen.wrap(e.name, w - 14, 2.1);
        lines.slice(0, 2).forEach((l, i) => pen.text(l, { x: x + 13.5, y: m + 0.75 + (i - (Math.min(2, lines.length) - 1) / 2) * 2.4 }, { size: 2.1 }));
        y += row;
      }
    }

    // title block, from the bottom up
    const top = h - MARGIN - block + 2;
    pen.line({ x: x - 3, y: top }, { x: x + w + MARGIN / 2, y: top }, { width: 0.35 });
    if (def.north) this.northArrow({ x: x + 10, y: top + 12 });
    if (def.scale) this.scaleBar({ x: x + 24, y: top + 9 }, w - 26);
    let t = top + 25;
    pen.rect({ x, y: t, w, h: 12.5 }, { width: 0.25, color: ACCENT }, '#fbf1ec');
    pen.block(DISCLAIMER, x + 1.5, t + 1.6, w - 3, { size: 2.3, bold: true, color: ACCENT });
    t += 17;
    pen.text('Project', { x, y: t }, { size: 1.9, color: GREY });
    pen.block(model.project.name || 'Untitled', x, t + 0.8, w, { size: 3.8, bold: true });
    t += 12;
    pen.line({ x, y: t - 3 }, { x: x + w, y: t - 3 }, { width: 0.13, color: PALE });
    pen.text('Drawing', { x, y: t }, { size: 1.9, color: GREY });
    pen.block(def.title, x, t + 0.8, w, { size: 3.2, bold: true });
    t += 13;
    pen.line({ x, y: t - 3 }, { x: x + w, y: t - 3 }, { width: 0.13, color: PALE });
    const cell = (label: string, value: string, cx: number, cy: number, size = 2.6) => {
      pen.text(label, { x: cx, y: cy }, { size: 1.9, color: GREY });
      pen.text(value, { x: cx, y: cy + 3.8 }, { size, bold: true });
    };
    cell('Scale', def.scale ? `1:${def.scale} @ ${def.paper}` : `not to scale, ${def.paper}`, x, t);
    cell('Date', model.date, x + 40, t);
    t += 9;
    cell('Drawing no.', def.number, x, t, 4);
    cell('Rev.', model.revision, x + 40, t, 4);
    cell('Sheet', `${this.index.at} / ${this.index.of}`, x + 56, t);
    t += 9;
    cell('Drawn', 'Floor Plan Studio', x, t, 2.2);
    cell('Checked and signed', '', x + 40, t);
    pen.line({ x: x + 40, y: t + 6 }, { x: x + w, y: t + 6 }, { width: 0.13 });
  }

  private northArrow(c: Vec2): void {
    const a = (this.model.project.site.northDeg * Math.PI) / 180;
    const at = (r: number, d: number): Vec2 => ({ x: c.x + Math.sin(a + d) * r, y: c.y - Math.cos(a + d) * r });
    this.pen.circle(c, 7, { width: 0.18 });
    this.pen.poly([at(6.4, 0), at(4.6, 2.55), c], { width: 0.18 }, INK);
    this.pen.poly([at(6.4, 0), at(4.6, -2.55), c], { width: 0.18 }, '#ffffff');
    this.pen.text('N', at(9, 0), { size: 3, bold: true, align: 'center', valign: 'middle' });
  }

  private scaleBar(at: Vec2, w: number): void {
    const { pen, def } = this;
    const k = 1000 / def.scale!;
    const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => s * 4 * k > w * 0.5) ?? 100;
    const l = step * k;
    const n = Math.max(1, Math.min(4, Math.floor(w / l)));
    for (let i = 0; i < n; i++) pen.rect({ x: at.x + i * l, y: at.y, w: l, h: 1.6 }, { width: 0.15 }, i % 2 ? '#ffffff' : INK);
    for (let i = 0; i <= n; i++) pen.text(`${+(i * step).toFixed(1)}`, { x: at.x + i * l, y: at.y + 4.4 }, { size: 2.1, align: 'center' });
    pen.text('metres', { x: at.x, y: at.y + 8 }, { size: 2.1, color: GREY });
  }
}
