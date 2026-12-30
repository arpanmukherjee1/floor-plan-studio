import type { Vec2 } from '../../types/model';
import { drawingArea, View, type Rect } from '../kit/paper';
import { GREY, INK, type Pen } from '../kit/pen';
import type { Sheet, SheetDef } from '../kit/sheet';
import type { DrawingModel } from '../model';
import type { SetOptions } from '../options';
import { loadBearing } from '../structure';

/** Typical build-ups at 1:10 or 1:20, fitted to the wall thickness of the project. */

type Pattern = 'concrete' | 'masonry' | 'insulation' | 'board' | 'timber' | 'gravel' | 'earth' | 'screed' | 'air' | 'tile' | 'membrane' | 'steel';
const LOOKS: Record<Pattern, { fill: string; name: string }> = {
  concrete: { fill: '#d3d6da', name: 'Concrete' }, masonry: { fill: '#e8c9b8', name: 'Masonry' }, insulation: { fill: '#f8ebc0', name: 'Insulation' },
  board: { fill: '#f4f4f2', name: 'Plaster or plasterboard' }, timber: { fill: '#dfc6a0', name: 'Timber' }, gravel: { fill: '#e7e3da', name: 'Hardcore or gravel' },
  earth: { fill: '#e6dccb', name: 'Ground' }, screed: { fill: '#e4e4e4', name: 'Screed' }, air: { fill: '#ffffff', name: 'Air gap' }, tile: { fill: '#c98f78', name: 'Tiles or covering' },
  membrane: { fill: '#1f2937', name: 'Membrane' }, steel: { fill: '#5b6472', name: 'Steel' },
};

interface Layer {
  name: string;
  t: number; // m
  pattern: Pattern;
}

/** Layers of the outside wall from outside to inside, filling exactly the drawn thickness. */
export function outsideWall(thickness: number): Layer[] {
  const fixed: Layer[] = [{ name: 'Render', t: 0.015, pattern: 'board' }];
  const inner: Layer = { name: 'Plaster', t: 0.0125, pattern: 'board' };
  const left = thickness - 0.0275;
  if (left < 0.2) return [...fixed, { name: 'Insulation', t: left * 0.45, pattern: 'insulation' }, { name: 'Blockwork', t: left * 0.55, pattern: 'masonry' }, inner];
  const block = left > 0.3 ? 0.14 : 0.1;
  return [...fixed, { name: 'Insulation, mineral wool or EPS', t: left - block, pattern: 'insulation' }, { name: 'Blockwork', t: block, pattern: 'masonry' }, inner];
}

const FLOOR: Layer[] = [
  { name: 'Floor finish', t: 0.015, pattern: 'tile' }, { name: 'Screed with floor pipes', t: 0.065, pattern: 'screed' }, { name: 'Insulation', t: 0.12, pattern: 'insulation' },
  { name: 'Damp-proof membrane', t: 0.004, pattern: 'membrane' }, { name: 'Reinforced concrete slab', t: 0.15, pattern: 'concrete' }, { name: 'Compacted hardcore', t: 0.15, pattern: 'gravel' },
];
const FLAT_ROOF: Layer[] = [
  { name: 'Gravel', t: 0.05, pattern: 'gravel' }, { name: 'Waterproofing, two layers', t: 0.008, pattern: 'membrane' }, { name: 'Insulation laid to falls', t: 0.18, pattern: 'insulation' },
  { name: 'Vapour barrier', t: 0.004, pattern: 'membrane' }, { name: 'Concrete slab or timber deck on joists', t: 0.2, pattern: 'concrete' }, { name: 'Ceiling plaster', t: 0.0125, pattern: 'board' },
];

export function detailSheets(model: DrawingModel, options: SetOptions): SheetDef[] {
  const ground = model.house.ground;
  if (!ground) return [];
  const outerT = Math.max(...ground.outside.map((f) => f.wall.thickness), 0.2);
  const carrying = loadBearing(ground);
  const inner = ground.floor.walls.filter((w) => !ground.outside.some((f) => f.wall === w));
  const innerT = inner[0]?.thickness ?? 0.1;
  const a = drawingArea(options.paper);
  const scale = a.h > 380 ? 10 : a.h > 250 ? 20 : 25;
  const { rules } = model;
  const wall = outsideWall(outerT);

  return [{
    number: 'A-600', title: 'Typical details', paper: options.paper, scale,
    draw: (s) => {
      const cells: Rect[] = [0, 1, 2, 3].map((i) => ({ x: a.x + (i % 2) * (a.w / 2), y: a.y + Math.floor(i / 2) * (a.h / 2), w: a.w / 2, h: a.h / 2 }));
      const k = 1000 / scale;
      const d = new Detail(s, scale);

      // 1: foot of the outside wall
      const foot = rules.structure;
      {
        const c = cells[0];
        const top = 0.75;
        const v = new View(scale, c.x + c.w * 0.34, c.y + 6 + top * k);
        d.start(v, c);
        const x0 = -outerT / 2;
        const x1 = outerT / 2;
        const right = Math.min(1.5, (c.w * 0.3) / k);
        d.box(-0.9, right + 0.02, -foot.stripDepth - 0.12, -0.05, 'earth');
        let y = 0;
        for (const l of FLOOR) {
          d.box(x1, right, y - l.t, y, l.pattern);
          y -= l.t;
        }
        d.box(-foot.stripWidth / 2, foot.stripWidth / 2, -foot.stripDepth, -foot.stripDepth + foot.stripThickness, 'concrete');
        const dpc = 0.1; // 150 above the ground
        d.box(x0, x1, -foot.stripDepth + foot.stripThickness, -0.15, 'masonry');
        const outer = wall[0].t + wall[1].t;
        d.box(x0, x0 + outer, -0.4, dpc, 'insulation');
        d.box(x0 + outer, x1, -0.15, dpc, 'masonry');
        d.stack(wall, x0, dpc, top);
        d.box(x0, x1, dpc - 0.004, dpc + 0.004, 'membrane');
        d.breakLine(x0 - 0.06, x1 + 0.06, top);
        d.ground(-0.9, x0, -0.05);
        d.dim(-foot.stripWidth / 2, foot.stripWidth / 2, -foot.stripDepth - 0.2, `${Math.round(foot.stripWidth * 1000)}`);
        d.dimV(-0.72, 0, -foot.stripDepth, `${Math.round(foot.stripDepth * 1000)}`);
        d.texts([
          ...wall.map((l, i) => ({ text: `${l.name}, ${mm(l.t)}`, at: { x: x0 + wall.slice(0, i).reduce((t, q) => t + q.t, 0) + l.t / 2, y: 0.55 - i * 0.05 } })),
          ...FLOOR.map((l, i) => ({ text: `${l.name}${l.t > 0.01 ? `, ${mm(l.t)}` : ''}`, at: { x: x1 + 0.25, y: -FLOOR.slice(0, i).reduce((t, q) => t + q.t, 0) - l.t / 2 } })),
          { text: `Strip footing, ${rules.structure.concrete}, reinforcement by engineer`, at: { x: foot.stripWidth / 2 - 0.05, y: -foot.stripDepth + foot.stripThickness / 2 } },
          { text: 'Damp-proof course 150 above the ground, lapped with the membrane', at: { x: x1 - 0.03, y: dpc } }, { text: 'Water-resistant insulation down the plinth', at: { x: x0 + 0.05, y: -0.3 } },
        ]);
        s.caption('1  Outside wall and foundation', c.x + 4, c.y + c.h - 9, scale);
      }

      // 2: wall to roof
      {
        const c = cells[1];
        const v = new View(scale, c.x + c.w * 0.36, c.y + c.h * 0.6);
        d.start(v, c);
        const x0 = -outerT / 2;
        const right = Math.min(1.6, (c.w * 0.27) / k);
        const low = -Math.min(0.75, (c.h * 0.22) / k);
        if (model.roof.kind === 'pitched') {
          const { pitchDeg, overhang } = model.project.site.roof;
          const tan = Math.tan((pitchDeg * Math.PI) / 180);
          const o = Math.min(overhang, 0.6);
          const seat = x0 + wall[0].t + wall[1].t;
          const y = (x: number) => 0.02 + (x - seat) * tan;
          const end = Math.min(right, (c.h * 0.42) / k / tan + seat);
          const low0 = y(x0 - o) - 0.03;
          const band = (from: number, to: number, p: Pattern) => d.poly([{ x: x0 - o, y: y(x0 - o) + from }, { x: end, y: y(end) + from }, { x: end, y: y(end) + to }, { x: x0 - o, y: y(x0 - o) + to }], p);
          d.stack(wall, x0, low, 0);
          d.box(x0 + wall[0].t + wall[1].t, outerT / 2 - 0.0125, -0.06, 0, 'timber');
          d.box(outerT / 2 - 0.0125, end, 0, 0.012, 'board');
          d.box(x0 - o, x0, low0, low0 + 0.012, 'board');
          const top = (x: number) => Math.max(0.03, Math.min(0.27, y(x) - 0.06));
          const knee = Math.min(end, seat + 0.31 / tan);
          d.poly([{ x: outerT / 2, y: 0.02 }, { x: end, y: 0.02 }, { x: end, y: top(end) }, { x: knee, y: top(knee) }, { x: outerT / 2, y: top(outerT / 2) }], 'insulation');
          band(-0.02, 0.13, 'timber');
          band(0.13, 0.138, 'membrane');
          band(0.138, 0.165, 'timber');
          band(0.165, 0.2, 'tile');
          d.gutter(x0 - o - 0.07, y(x0 - o) + 0.12);
          d.breakLine(x0 - 0.06, outerT / 2 + 0.06, low);
          d.texts([
            { text: 'Roof covering on battens', at: { x: end * 0.5, y: y(end * 0.5) + 0.19 } }, { text: 'Breathable membrane', at: { x: end * 0.45, y: y(end * 0.45) + 0.134 } },
            { text: 'Rafter 50 x 150 or trussed rafter, size by engineer', at: { x: end * 0.6, y: y(end * 0.6) + 0.06 } }, { text: 'Insulation, 250, with a 50 air path at the eaves', at: { x: end * 0.75, y: 0.15 } },
            { text: 'Vapour barrier and plasterboard, 12.5', at: { x: end * 0.8, y: 0.006 } }, { text: 'Wall plate, strapped down', at: { x: 0.03, y: -0.03 } },
          ]);
        } else {
          const h = FLAT_ROOF.reduce((t, l) => t + l.t, 0);
          let y = h - 0.0125;
          for (const l of FLAT_ROOF) {
            d.box(l.pattern === 'concrete' ? x0 + wall[0].t + wall[1].t : outerT / 2, right, y - l.t, y, l.pattern);
            y -= l.t;
          }
          d.stack(wall, x0, low, 0);
          d.box(x0, x0 + wall[0].t + wall[1].t, 0, h + 0.18, 'insulation');
          d.box(x0 + wall[0].t + wall[1].t, outerT / 2, 0.2, h + 0.18, 'masonry');
          d.box(x0 - 0.04, outerT / 2 + 0.04, h + 0.18, h + 0.2, 'steel');
          d.breakLine(x0 - 0.06, outerT / 2 + 0.06, low);
          let top = h - 0.0125;
          d.texts([
            { text: 'Metal coping with drip', at: { x: 0, y: h + 0.19 } },
            ...FLAT_ROOF.map((l) => ({ text: `${l.name}${l.t > 0.01 ? `, ${mm(l.t)}` : ''}`, at: { x: outerT / 2 + 0.3, y: (top -= l.t) + l.t / 2 } })),
            { text: 'Turn the waterproofing up at least 150', at: { x: outerT / 2, y: h + 0.05 } },
          ]);
        }
        s.caption(model.roof.kind === 'pitched' ? '2  Eaves' : '2  Roof edge with parapet', c.x + 4, c.y + c.h - 9, scale);
      }

      // 3: inner wall and floor
      if (inner.length) {
        const c = cells[2];
        const v = new View(scale, c.x + c.w * 0.34, c.y + 6 + 0.9 * k);
        d.start(v, c);
        const bearing = inner.some((w) => carrying.has(w.id));
        const half = innerT / 2;
        const right = Math.min(1.2, (c.w * 0.3) / k);
        let y = 0;
        for (const l of FLOOR) {
          for (const [p, q] of l.pattern === 'concrete' || l.pattern === 'gravel' || l.pattern === 'membrane' ? [[-0.7, right]] : [[-0.7, -half], [half, right]]) d.box(p, q, y - l.t, y, l.pattern);
          y -= l.t;
        }
        const foot = -FLOOR.slice(0, 3).reduce((t, l) => t + l.t, 0);
        d.box(-half, half, foot, 0.8, bearing ? 'masonry' : 'insulation');
        for (const sgn of [-1, 1]) d.box(sgn < 0 ? -half : half - 0.0125, sgn < 0 ? -half + 0.0125 : half, foot, 0.8, 'board');
        for (const sgn of [-1, 1]) d.box(sgn < 0 ? -half - 0.015 : half, sgn < 0 ? -half : half + 0.015, 0, 0.09, 'timber');
        d.breakLine(-half - 0.06, half + 0.06, 0.8);
        d.dim(-half, half, 0.72, mm(innerT));
        d.texts([
          { text: bearing ? 'Blockwork, plastered on both sides' : 'Metal or timber studs, mineral wool between', at: { x: 0, y: 0.5 } },
          { text: 'Plasterboard, 12.5 (moisture-resistant in wet rooms)', at: { x: half - 0.006, y: 0.35 } }, { text: 'Skirting', at: { x: half + 0.008, y: 0.05 } },
          { text: 'Resilient strip round the screed', at: { x: half + 0.01, y: -0.05 } }, { text: 'Load-bearing walls stand on a strip footing, see the foundation plan', at: { x: 0.2, y: foot - 0.1 } },
        ]);
        s.caption('3  Inner wall and floor', c.x + 4, c.y + c.h - 9, scale);
      }

      // 4: window
      {
        const c = cells[3];
        const v = new View(scale, c.x + c.w * 0.4, c.y + c.h * 0.46);
        d.start(v, c);
        const x0 = -outerT / 2;
        const x1 = outerT / 2;
        const g = 0.42;
        const e = 0.62;
        d.stack(wall, x0, -g - e * 0.75, -g);
        d.stack(wall, x0, g + 0.2, g + e * 0.75);
        const ins = wall[0].t + wall[1].t;
        d.box(x0, x0 + ins, g, g + 0.2, 'insulation');
        d.box(x0 + ins, x1, g, g + 0.2, 'concrete');
        const fx = x0 + ins - 0.05;
        for (const [p, q] of [[-g, -g + 0.09], [g - 0.09, g]]) d.box(fx, fx + 0.08, p, q, 'timber');
        d.box(fx + 0.025, fx + 0.032, -g + 0.07, g - 0.07, 'steel');
        d.box(fx + 0.048, fx + 0.055, -g + 0.07, g - 0.07, 'steel');
        d.poly([{ x: x0 - 0.05, y: -g - 0.03 }, { x: fx, y: -g }, { x: fx, y: -g - 0.03 }, { x: x0 - 0.05, y: -g - 0.045 }], 'steel');
        d.box(fx + 0.08, x1 + 0.04, -g, -g + 0.025, 'timber');
        d.breakLine(x0 - 0.06, x1 + 0.06, g + e * 0.75);
        d.breakLine(x0 - 0.06, x1 + 0.06, -g - e * 0.75);
        d.texts([
          { text: `Lintel, bearing ${mm(rules.structure.bearing)} each side`, at: { x: x1 - 0.04, y: g + 0.1 } }, { text: 'Insulated reveal, airtight tape inside', at: { x: fx + 0.06, y: g - 0.04 } },
          { text: 'Double or triple glazing', at: { x: fx + 0.05, y: 0.05 } }, { text: 'Inside sill board', at: { x: x1, y: -g + 0.012 } }, { text: 'Outside sill with fall and drip', at: { x: fx - 0.03, y: -g - 0.02 } },
          { text: 'Damp-proof course under the sill', at: { x: x1 - 0.05, y: -g - 0.002 } },
        ]);
        s.caption('4  Window, head and sill', c.x + 4, c.y + c.h - 9, scale);
      }
      for (const p of d.used) s.use({ name: LOOKS[p].name, fill: LOOKS[p].fill });
      s.note(
        'Typical details, fitted to the wall thicknesses in the plan. The designer checks insulation, moisture and fire resistance against local rules.',
        `Outside wall ${mm(outerT)} thick in the plan${outerT < 0.3 ? '; that leaves little room for insulation, and new homes usually need 300 to 400' : ''}.`,
        'Dimensions in millimetres.',
      );
    },
  }];
}

const mm = (m: number) => `${Math.round(m * 1000)}`;

/** Draws in metres round a detail's own origin, y up. */
class Detail {
  readonly used = new Set<Pattern>();
  private v!: View;
  private cell!: Rect;
  private pen: Pen;
  constructor(private s: Sheet, readonly scale: number) {
    this.pen = s.pen;
  }

  start(v: View, cell: Rect): void {
    this.v = v;
    this.cell = cell;
  }
  private at = (x: number, y: number): Vec2 => this.v.xy(x, -y);

  box(x0: number, x1: number, y0: number, y1: number, pattern: Pattern): void {
    this.poly([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], pattern);
  }

  poly(points: Vec2[], pattern: Pattern): void {
    const pts = points.map((p) => this.at(p.x, p.y));
    this.used.add(pattern);
    const line = pattern === 'earth' ? null : { width: pattern === 'membrane' ? 0.1 : 0.2 };
    this.pen.poly(pts, line, LOOKS[pattern].fill);
    if (pattern === 'masonry') this.pen.hatch(pts, 1.6, 45, { color: '#b98a72' });
    if (pattern === 'concrete') this.dots(pts, 2.4);
    if (pattern === 'gravel') this.dots(pts, 1.6);
    if (pattern === 'insulation') this.pen.hatch(pts, 1.5, 60, { color: '#d9bf62' });
    if (line) this.pen.poly(pts, line);
  }

  /** Speckle, always the same for the same shape. */
  private dots(pts: Vec2[], gap: number): void {
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    this.pen.clip(pts, () => {
      let i = 0;
      for (let y = Math.min(...ys) + gap / 2; y < Math.max(...ys); y += gap)
        for (let x = Math.min(...xs) + ((i++ % 2) + 0.5) * (gap / 2); x < Math.max(...xs); x += gap) this.pen.circle({ x: x + Math.sin(i * 7 + x) * 0.3, y: y + Math.cos(i * 3 + x) * 0.3 }, 0.14, null, GREY);
    });
  }

  stack(layers: Layer[], x: number, y0: number, y1: number): void {
    for (const l of layers) {
      this.box(x, x + l.t, y0, y1, l.pattern);
      x += l.t;
    }
  }

  breakLine(x0: number, x1: number, y: number): void {
    const m = (x0 + x1) / 2;
    const w = (x1 - x0) * 0.08;
    this.pen.path([[x0, 0], [m - w, 0], [m - w / 2, w * 1.6], [m + w / 2, -w * 1.6], [m + w, 0], [x1, 0]].map(([x, d]) => this.at(x, y + d)), { width: 0.2 });
  }

  ground(x0: number, x1: number, y: number): void {
    this.pen.line(this.at(x0, y), this.at(x1, y), { width: 0.5 });
  }

  gutter(x: number, y: number): void {
    const r = 0.06;
    this.pen.path(Array.from({ length: 9 }, (_, i) => this.at(x - Math.cos((i * Math.PI) / 8) * r, y - Math.sin((i * Math.PI) / 8) * r)), { width: 0.4 });
  }

  dim(x0: number, x1: number, y: number, text: string): void {
    const [a, b] = [this.at(x0, y), this.at(x1, y)];
    this.pen.line(a, b, { width: 0.13 });
    for (const p of [a, b]) this.pen.line({ x: p.x - 0.8, y: p.y + 0.8 }, { x: p.x + 0.8, y: p.y - 0.8 }, { width: 0.3 });
    this.pen.text(text, { x: (a.x + b.x) / 2, y: a.y - 0.8 }, { size: 2.1, align: 'center' });
  }

  dimV(x: number, y0: number, y1: number, text: string): void {
    const [a, b] = [this.at(x, y0), this.at(x, y1)];
    this.pen.line(a, b, { width: 0.13 });
    for (const p of [a, b]) this.pen.line({ x: p.x - 0.8, y: p.y + 0.8 }, { x: p.x + 0.8, y: p.y - 0.8 }, { width: 0.3 });
    this.pen.text(text, { x: a.x - 0.8, y: (a.y + b.y) / 2 }, { size: 2.1, align: 'center', angle: 90 });
  }

  /** Callouts in one column at the right, in the order of their heights, so no leaders cross. */
  texts(list: { text: string; at: Vec2 }[]): void {
    const x = this.cell.x + this.cell.w * 0.66;
    const w = this.cell.w * 0.33 - 2;
    const items = list.map((l) => ({ p: this.at(l.at.x, l.at.y), lines: this.pen.wrap(l.text, w, 2.1) })).sort((a, b) => a.p.y - b.p.y || b.p.x - a.p.x);
    const height = (i: (typeof items)[0]) => i.lines.length * 2.7 + 1.2;
    const total = items.reduce((t, i) => t + height(i), 0);
    const bottom = this.cell.y + this.cell.h - 14;
    let y = Math.max(this.cell.y + 4, Math.min(bottom - total, items[0].p.y - 6));
    items.forEach((it, i) => {
      const rest = items.slice(i).reduce((t, q) => t + height(q), 0);
      y = Math.min(Math.max(y, it.p.y - 1.5), bottom - rest);
      const ty = y + 1.9;
      this.pen.circle(it.p, 0.35, null, INK);
      this.pen.path([it.p, { x: x - 5, y: ty - 0.7 }, { x: x - 1, y: ty - 0.7 }], { width: 0.1, color: GREY });
      it.lines.forEach((l, k) => this.pen.text(l, { x, y: ty + k * 2.7 }, { size: 2.1 }));
      y += height(it);
    });
  }
}
