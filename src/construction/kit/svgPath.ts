import type { Vec2 } from '../../types/model';

/** Turns the SVG path data of the plan symbols into polylines, for the PDF. */

export interface PolyLine {
  points: Vec2[];
  closed: boolean;
}

export function flattenPath(d: string): PolyLine[] {
  const out: PolyLine[] = [];
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  let i = 0;
  let cmd = '';
  let at: Vec2 = { x: 0, y: 0 };
  let line: PolyLine | null = null;
  let control: Vec2 | null = null;
  const num = () => Number(tokens[i++]);
  const to = (p: Vec2) => {
    line ??= start(at);
    line.points.push(p);
    at = p;
  };
  const start = (p: Vec2) => {
    const l: PolyLine = { points: [p], closed: false };
    out.push(l);
    return l;
  };
  const cubic = (a: Vec2, b: Vec2, c: Vec2) => {
    const o = at;
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const u = 1 - t;
      const f = (x: 'x' | 'y') => u ** 3 * o[x] + 3 * u * u * t * a[x] + 3 * u * t * t * b[x] + t ** 3 * c[x];
      to({ x: f('x'), y: f('y') });
    }
    control = b;
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const o = rel ? at : { x: 0, y: 0 };
    const xy = (): Vec2 => ({ x: o.x + num(), y: o.y + num() });
    const keep = control;
    control = null;
    switch (cmd.toUpperCase()) {
      case 'M': {
        at = xy();
        line = start(at);
        cmd = rel ? 'l' : 'L'; // further pairs are lines
        break;
      }
      case 'L': to(xy()); break;
      case 'H': to({ x: o.x + num(), y: at.y }); break;
      case 'V': to({ x: at.x, y: o.y + num() }); break;
      case 'C': cubic(xy(), xy(), xy()); break;
      case 'S': cubic(keep ? { x: 2 * at.x - (keep as Vec2).x, y: 2 * at.y - (keep as Vec2).y } : at, xy(), xy()); break;
      case 'Q': {
        const [c, e, s] = [xy(), xy(), at];
        cubic({ x: s.x + ((c.x - s.x) * 2) / 3, y: s.y + ((c.y - s.y) * 2) / 3 }, { x: e.x + ((c.x - e.x) * 2) / 3, y: e.y + ((c.y - e.y) * 2) / 3 }, e);
        break;
      }
      case 'A': {
        const [rx, ry, turn, large, sweep] = [num(), num(), num(), num(), num()];
        for (const p of arc(at, xy(), rx, ry, turn, !!large, !!sweep)) to(p);
        break;
      }
      case 'Z': {
        if (line) {
          (line as PolyLine).closed = true;
          at = (line as PolyLine).points[0];
        }
        line = null;
        break;
      }
      default: i++;
    }
  }
  return out.filter((l) => l.points.length > 1);
}

/** Points along an elliptical arc (SVG endpoint form), start left out. */
function arc(a: Vec2, b: Vec2, rx0: number, ry0: number, turn: number, large: boolean, sweep: boolean): Vec2[] {
  const phi = (turn * Math.PI) / 180;
  const [c, s] = [Math.cos(phi), Math.sin(phi)];
  const dx = (a.x - b.x) / 2;
  const dy = (a.y - b.y) / 2;
  const x1 = c * dx + s * dy;
  const y1 = -s * dx + c * dy;
  let [rx, ry] = [Math.abs(rx0), Math.abs(ry0)];
  if (!rx || !ry) return [b];
  const grow = Math.sqrt((x1 / rx) ** 2 + (y1 / ry) ** 2);
  if (grow > 1) [rx, ry] = [rx * grow, ry * grow];
  const q = (rx * ry) ** 2 - (rx * y1) ** 2 - (ry * x1) ** 2;
  const f = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, q) / ((rx * y1) ** 2 + (ry * x1) ** 2 || 1));
  const cx1 = (f * rx * y1) / ry;
  const cy1 = (-f * ry * x1) / rx;
  const cx = c * cx1 - s * cy1 + (a.x + b.x) / 2;
  const cy = s * cx1 + c * cy1 + (a.y + b.y) / 2;
  const t0 = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx);
  let dt = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - t0;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  const n = Math.max(3, Math.ceil(Math.abs(dt) / 0.3));
  return Array.from({ length: n }, (_, k) => {
    if (k === n - 1) return b;
    const t = t0 + (dt * (k + 1)) / n;
    return { x: cx + rx * Math.cos(t) * c - ry * Math.sin(t) * s, y: cy + rx * Math.cos(t) * s + ry * Math.sin(t) * c };
  });
}
