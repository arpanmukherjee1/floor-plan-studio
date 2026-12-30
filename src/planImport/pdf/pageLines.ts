import type { PageText, Primitive } from '../types';

/** Turns pdf.js's drawing instructions into plain lines and fills, in page pixels. */

/** What is used of pdf.js; its browser and Node builds both fit. */
export interface PdfPage {
  getViewport(o: { scale: number }): { width: number; height: number; transform: number[] };
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  getTextContent(): Promise<{ items: unknown[] }>;
}
export type PdfOps = Record<string, number>;

export interface PageContent {
  /** Pixels of the page at 1 px = 1/72 inch (times the PDF's user unit). */
  width: number;
  height: number;
  prims: Primitive[];
  texts: PageText[];
  /** Share of the page covered by its largest picture: a scan covers nearly all of it. */
  pictureShare: number;
}

type Matrix = [number, number, number, number, number, number];

const times = (m: Matrix, n: ArrayLike<number>): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const px = (m: Matrix, x: number, y: number) => m[0] * x + m[2] * y + m[4];
const py = (m: Matrix, x: number, y: number) => m[1] * x + m[3] * y + m[5];

interface Pen {
  m: Matrix;
  width: number;
  stroke: number;
  fill: number;
  strokeAlpha: number;
  fillAlpha: number;
  dashed: boolean;
}

/** `isVisible`: layers that are switched off in the file are not drawn. */
export async function readPage(page: PdfPage, OPS: PdfOps, isVisible: (group: unknown) => boolean = () => true): Promise<PageContent> {
  const view = page.getViewport({ scale: 1 });
  const [{ fnArray, argsArray }, content] = await Promise.all([page.getOperatorList(), page.getTextContent()]);
  const prims: Primitive[] = [];
  let pictureShare = 0;
  let pen: Pen = { m: view.transform as Matrix, width: 1, stroke: 0, fill: 0, strokeAlpha: 1, fillAlpha: 1, dashed: false };
  const stack: Pen[] = [];
  const layers: boolean[] = [];

  const paint = (path: ArrayLike<number> | undefined, stroke: boolean, fill: boolean) => {
    if (!path || layers.includes(false)) return;
    const parts = subpaths(path, pen.m);
    if (fill && parts.length) prims.push({ kind: 'fill', rings: parts.map((p) => p.points), grey: mix(pen.fill, pen.fillAlpha) });
    if (!stroke) return;
    const width = pen.width * Math.sqrt(Math.abs(pen.m[0] * pen.m[3] - pen.m[1] * pen.m[2]));
    for (const p of parts) if (p.points.length > 3) prims.push({ kind: 'line', ...p, width, grey: mix(pen.stroke, pen.strokeAlpha), ...(pen.dashed ? { dashed: true } : {}) });
  };

  fnArray.forEach((fn, i) => {
    const args = (argsArray[i] ?? []) as unknown[];
    switch (fn) {
      case OPS.save:
        stack.push({ ...pen });
        break;
      case OPS.restore:
      case OPS.paintFormXObjectEnd:
        pen = stack.pop() ?? pen;
        break;
      case OPS.paintFormXObjectBegin:
        stack.push({ ...pen });
        if (args[0]) pen = { ...pen, m: times(pen.m, args[0] as number[]) };
        break;
      case OPS.transform:
        pen = { ...pen, m: times(pen.m, args as number[]) };
        break;
      case OPS.setLineWidth:
        pen = { ...pen, width: args[0] as number };
        break;
      case OPS.setDash:
        pen = { ...pen, dashed: (args[0] as number[] | undefined)?.some((d) => d > 0) ?? false };
        break;
      case OPS.setStrokeRGBColor:
        pen = { ...pen, stroke: greyOf(args) };
        break;
      case OPS.setFillRGBColor:
        pen = { ...pen, fill: greyOf(args) };
        break;
      case OPS.setStrokeColorN:
        pen = { ...pen, stroke: 100 };
        break;
      case OPS.setFillColorN: // a pattern: most often the hatch of a wall
        pen = { ...pen, fill: 120 };
        break;
      case OPS.setGState:
        for (const [key, value] of (args[0] as [string, unknown][] | undefined) ?? []) {
          if (key === 'LW') pen = { ...pen, width: value as number };
          if (key === 'CA') pen = { ...pen, strokeAlpha: value as number };
          if (key === 'ca') pen = { ...pen, fillAlpha: value as number };
          if (key === 'D') pen = { ...pen, dashed: ((value as [number[]])[0] ?? []).some((d) => d > 0) };
        }
        break;
      case OPS.beginMarkedContent:
        layers.push(true);
        break;
      case OPS.beginMarkedContentProps:
        layers.push(args[0] !== 'OC' || isVisible(args[1]));
        break;
      case OPS.endMarkedContent:
        layers.pop();
        break;
      case OPS.constructPath: {
        const op = args[0] as number;
        const stroke = [OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(op);
        const fill = [OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(op);
        paint((args[1] as (ArrayLike<number> | undefined)[] | undefined)?.[0], stroke, fill);
        break;
      }
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject: {
        const area = Math.abs(pen.m[0] * pen.m[3] - pen.m[1] * pen.m[2]); // pictures fill the unit square
        if (!layers.includes(false)) pictureShare = Math.max(pictureShare, area / (view.width * view.height));
        break;
      }
    }
  });
  return { width: view.width, height: view.height, prims, texts: readTexts(content.items, view.transform as Matrix), pictureShare };
}

const mix = (grey: number, alpha: number) => Math.round(255 - (255 - grey) * alpha);

function greyOf(args: unknown[]): number {
  const [a, b, c] = args;
  if (typeof a === 'string') {
    const n = parseInt(a.slice(1), 16);
    return Math.round((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11);
  }
  return typeof a === 'number' ? Math.round(a * 0.3 + Number(b) * 0.59 + Number(c) * 0.11) : 0;
}

const CURVE_STEPS = 8;

/** pdf.js path: 0 move, 1 line, 2 cubic, 3 quadratic, 4 close, each followed by its points. */
function subpaths(d: ArrayLike<number>, m: Matrix): { points: number[]; closed: boolean }[] {
  const out: { points: number[]; closed: boolean }[] = [];
  let now: { points: number[]; closed: boolean } | null = null;
  let [x, y] = [0, 0];
  const add = (nx: number, ny: number) => {
    if (!now || now.closed) out.push((now = { points: [px(m, x, y), py(m, x, y)], closed: false }));
    now.points.push(px(m, nx, ny), py(m, nx, ny));
  };
  for (let i = 0; i < d.length; ) {
    const op = d[i++];
    if (op === 0) {
      [x, y] = [d[i++], d[i++]];
      out.push((now = { points: [px(m, x, y), py(m, x, y)], closed: false }));
    } else if (op === 1) {
      const [nx, ny] = [d[i++], d[i++]];
      add(nx, ny);
      [x, y] = [nx, ny];
    } else if (op === 2 || op === 3) {
      const p = op === 2 ? [d[i], d[i + 1], d[i + 2], d[i + 3], d[i + 4], d[i + 5]] : [d[i], d[i + 1], d[i], d[i + 1], d[i + 2], d[i + 3]];
      const k = op === 2 ? 1 : 2 / 3; // a quadratic curve is a cubic with its handles at two thirds
      i += op === 2 ? 6 : 4;
      const [x1, y1] = op === 2 ? [p[0], p[1]] : [x + (p[0] - x) * k, y + (p[1] - y) * k];
      const [x2, y2] = op === 2 ? [p[2], p[3]] : [p[4] + (p[0] - p[4]) * k, p[5] + (p[1] - p[5]) * k];
      for (let s = 1; s <= CURVE_STEPS; s++) {
        const t = s / CURVE_STEPS;
        const u = 1 - t;
        const at = (a: number, b: number, c: number, e: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * e;
        add(at(x, x1, x2, p[4]), at(y, y1, y2, p[5]));
      }
      [x, y] = [p[4], p[5]];
    } else if (op === 4) {
      if (now) now.closed = true;
    } else break; // not a path this version knows
  }
  return out.filter((p) => p.points.length > 2);
}

interface TextItem {
  str: string;
  width: number;
  height: number;
  transform: number[];
}

function readTexts(items: unknown[], view: Matrix): PageText[] {
  const out: PageText[] = [];
  for (const item of items as TextItem[]) {
    if (!item.str?.trim()) continue;
    const m = times(view, item.transform);
    const unit = Math.hypot(view[0], view[1]);
    const height = Math.hypot(m[2], m[3]);
    const width = item.width * unit;
    const angle = Math.atan2(m[1], m[0]);
    const up = height * 0.35; // from the baseline to the middle of a digit
    out.push({
      text: item.str.trim(),
      at: { x: m[4] + (Math.cos(angle) * width) / 2 + Math.sin(angle) * up, y: m[5] + (Math.sin(angle) * width) / 2 - Math.cos(angle) * up },
      width,
      height,
      angle,
    });
  }
  return joinWords(out);
}

/** Words of one line that the file stores apart. */
function joinWords(list: PageText[]): PageText[] {
  const out: PageText[] = [];
  for (const t of list) {
    const last = out.at(-1);
    if (last && Math.abs(last.angle - t.angle) < 0.01 && Math.abs(last.height - t.height) < last.height * 0.1) {
      const [c, s] = [Math.cos(t.angle), Math.sin(t.angle)];
      const [dx, dy] = [t.at.x - last.at.x, t.at.y - last.at.y];
      const gap = dx * c + dy * s - (last.width + t.width) / 2;
      if (Math.abs(-dx * s + dy * c) < t.height * 0.2 && gap > -t.height * 0.3 && gap < t.height * 0.5) {
        const width = last.width + gap + t.width;
        const shift = (width - last.width) / 2;
        out[out.length - 1] = { ...last, text: `${last.text}${gap > t.height * 0.12 ? ' ' : ''}${t.text}`, width, at: { x: last.at.x + c * shift, y: last.at.y + s * shift } };
        continue;
      }
    }
    out.push(t);
  }
  return out;
}

export function scaleContent(c: PageContent, k: number): PageContent {
  return {
    ...c,
    width: c.width * k,
    height: c.height * k,
    prims: c.prims.map((p) => (p.kind === 'fill' ? { ...p, rings: p.rings.map((r) => r.map((v) => v * k)) } : { ...p, points: p.points.map((v) => v * k), width: p.width * k })),
    texts: c.texts.map((t) => ({ ...t, at: { x: t.at.x * k, y: t.at.y * k }, width: t.width * k, height: t.height * k })),
  };
}
