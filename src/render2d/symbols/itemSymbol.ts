import type { CatalogCategory, CatalogItemDef } from '../../types/model';

/**
 * Architectural plan symbols as SVG path data in metres, origin at the footprint centre, back at -y.
 * The same marks draw the 2D plan (Konva Path) and the catalog fallback icons (SVG).
 */
export interface Mark {
  d: string;
  /** body = the item's own colour, light = lighter tint, none = linework only */
  fill?: 'body' | 'light';
  dash?: boolean;
}

const n = (v: number) => +v.toFixed(4);

function rect(x: number, y: number, w: number, h: number, r = 0): string {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!k) return `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;
  return `M${n(x + k)} ${n(y)}h${n(w - 2 * k)}a${n(k)} ${n(k)} 0 0 1 ${n(k)} ${n(k)}v${n(h - 2 * k)}a${n(k)} ${n(k)} 0 0 1 ${n(-k)} ${n(k)}h${n(2 * k - w)}a${n(k)} ${n(k)} 0 0 1 ${n(-k)} ${n(-k)}v${n(2 * k - h)}a${n(k)} ${n(k)} 0 0 1 ${n(k)} ${n(-k)}z`;
}
const ellipse = (x: number, y: number, rx: number, ry = rx): string =>
  `M${n(x - rx)} ${n(y)}a${n(rx)} ${n(ry)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-2 * rx)} 0z`;
const line = (...p: number[]): string => p.reduce((s, v, i) => (i % 2 ? `${s} ${n(v)}` : `${s}${i ? 'L' : 'M'}${n(v)}`), '');

type Draw = (w: number, d: number) => Mark[];
const frame = (w: number, d: number, r = 0.02): Mark => ({ d: rect(-w / 2, -d / 2, w, d, r), fill: 'body' });

const sofa: Draw = (w, d) => {
  const arm = Math.min(0.2, w * 0.14);
  const back = Math.min(0.22, d * 0.26);
  const inner = w - 2 * arm;
  const seats = Math.max(1, Math.round(inner / 0.75));
  const marks: Mark[] = [frame(w, d, 0.09)];
  for (let i = 0; i < seats; i++)
    marks.push({ d: rect(-inner / 2 + (i * inner) / seats, -d / 2 + back, inner / seats, d - back - 0.02, 0.06), fill: 'light' });
  marks.push({ d: line(-w / 2 + arm, d / 2 - 0.04, -w / 2 + arm, -d / 2 + back, w / 2 - arm, -d / 2 + back, w / 2 - arm, d / 2 - 0.04) });
  return marks;
};

const chair: Draw = (w, d) => [
  frame(w, d, Math.min(w, d) * 0.18),
  { d: rect(-w / 2, -d / 2, w, d * 0.16, d * 0.08), fill: 'light' },
];

const officeChair: Draw = (w, d) => {
  const r = Math.min(w, d) / 2;
  const legs = [0, 1, 2, 3, 4].map((i) => {
    const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
    return line(0, 0, Math.cos(a) * r, Math.sin(a) * r);
  });
  return [{ d: legs.join('') }, { d: rect(-r * 0.75, -r * 0.7, r * 1.5, r * 1.45, r * 0.4), fill: 'body' }, { d: rect(-r * 0.7, -r * 0.95, r * 1.4, r * 0.3, r * 0.14), fill: 'light' }];
};

const roundTop: Draw = (w, d) => [{ d: ellipse(0, 0, w / 2, d / 2), fill: 'body' }, { d: ellipse(0, 0, w / 2 - 0.05, d / 2 - 0.05) }];
const table: Draw = (w, d) => [frame(w, d, 0.03), { d: rect(-w / 2 + 0.05, -d / 2 + 0.05, w - 0.1, d - 0.1, 0.02) }];

const desk: Draw = (w, d) => [
  frame(w, d),
  { d: rect(-0.27, -d / 2 + 0.07, 0.54, 0.09, 0.02), fill: 'light' },
  { d: rect(-0.2, d / 2 - 0.24, 0.4, 0.14, 0.015), fill: 'light' },
];

const bed: Draw = (w, d) => {
  const pillows = w > 1.25 ? 2 : 1;
  const pw = Math.min(0.68, (w - 0.16) / pillows - 0.06);
  const marks: Mark[] = [frame(w, d, 0.04), { d: rect(-w / 2, -d / 2, w, 0.07), fill: 'light' }];
  for (let i = 0; i < pillows; i++) marks.push({ d: rect(-pw / 2 + (i - (pillows - 1) / 2) * (pw + 0.08), -d / 2 + 0.14, pw, 0.4, 0.08), fill: 'light' });
  const fold = -d / 2 + 0.66;
  marks.push({ d: line(-w / 2, fold, w / 2, fold) }, { d: line(-w / 2, fold + 0.22, w / 2, fold + 0.22) });
  return marks;
};

/** Cased furniture: front edge doubled, doors divided. */
const cabinet: Draw = (w, d) => {
  const doors = Math.max(1, Math.round(w / 0.55));
  const marks: Mark[] = [frame(w, d), { d: line(-w / 2, d / 2 - 0.03, w / 2, d / 2 - 0.03) }];
  for (let i = 1; i < doors; i++) marks.push({ d: line(-w / 2 + (i * w) / doors, d / 2 - 0.03, -w / 2 + (i * w) / doors, d / 2) });
  return marks;
};

const wardrobe: Draw = (w, d) => {
  const marks = cabinet(w, d);
  marks.push({ d: line(-w / 2 + 0.04, 0, w / 2 - 0.04, 0) });
  const count = Math.max(3, Math.floor(w / 0.14));
  let hangers = '';
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / count;
    hangers += line(x - 0.025, -d * 0.32, x + 0.025, d * 0.3);
  }
  marks.push({ d: hangers });
  return marks;
};

const shelf: Draw = (w, d) => [frame(w, d, 0), { d: line(-w / 2, -d / 2, w / 2, d / 2) + line(w / 2, -d / 2, -w / 2, d / 2) }];

const screen: Draw = (w, d) => [
  ...cabinet(w, d),
  { d: rect(-Math.min(0.6, w * 0.4), -d / 2 + 0.08, Math.min(1.2, w * 0.8), 0.05, 0.01), fill: 'light' },
];

const counter: Draw = (w, d) => [frame(w, d, 0), { d: line(-w / 2, d / 2 - 0.05, w / 2, d / 2 - 0.05) }];

const basin: Draw = (w, d) => [
  frame(w, d, 0.05),
  { d: ellipse(0, d * 0.06, w * 0.38, d * 0.32), fill: 'light' },
  { d: ellipse(0, d * 0.06, 0.022) },
  { d: line(0, -d / 2 + 0.03, 0, -d / 2 + 0.13) },
];

const hob: Draw = (w, d) => [
  frame(w, d),
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]): Mark => ({ d: ellipse(sx * w * 0.23, sy * d * 0.22, Math.min(w, d) * (sx === sy ? 0.16 : 0.12)), fill: 'light' })),
];

const fridge: Draw = (w, d) => [frame(w, d), { d: line(-w / 2, d / 2 - 0.06, w / 2, d / 2 - 0.06) }, { d: line(-w / 2, -d / 2, w / 2, d / 2 - 0.06) }];
const washer: Draw = (w, d) => [frame(w, d), { d: ellipse(0, 0.02, Math.min(w, d) * 0.34), fill: 'light' }, { d: line(-w / 2, -d / 2 + 0.1, w / 2, -d / 2 + 0.1) }];

const toilet: Draw = (w, d) => [
  { d: rect(-w / 2, -d / 2, w, d * 0.27, 0.03), fill: 'body' },
  { d: ellipse(0, d * 0.13, w * 0.46, d * 0.36), fill: 'body' },
  { d: ellipse(0, d * 0.15, w * 0.33, d * 0.27), fill: 'light' },
];

const bathtub: Draw = (w, d) => [
  frame(w, d, 0.05),
  { d: rect(-w / 2 + 0.07, -d / 2 + 0.07, w - 0.14, d - 0.14, d * 0.32), fill: 'light' },
  { d: ellipse(-w / 2 + 0.26, 0, 0.025) },
];

const shower: Draw = (w, d) => [frame(w, d, 0), { d: line(-w / 2, -d / 2, w / 2, d / 2) + line(w / 2, -d / 2, -w / 2, d / 2) }, { d: ellipse(0, 0, 0.05), fill: 'light' }];

const lamp: Draw = (w, d) => {
  const r = Math.min(w, d) / 2;
  return [{ d: ellipse(0, 0, r), fill: 'light' }, { d: line(-r, 0, r, 0) + line(0, -r, 0, r) }, { d: ellipse(0, 0, r * 0.4), fill: 'body' }];
};
const pendant: Draw = (w, d) => lamp(w, d).map((m, i) => (i === 0 ? { d: m.d, dash: true } : m)).slice(0, 2);

const plant: Draw = (w, d) => {
  const r = Math.min(w, d) / 2;
  let leaves = '';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 2 * Math.PI;
    const tip = r * (i % 2 ? 0.82 : 1);
    const at = (rad: number, ang: number) => `${n(Math.cos(ang) * rad)} ${n(Math.sin(ang) * rad)}`;
    leaves += `M0 0Q${at(tip * 0.65, a - 0.42)} ${at(tip, a)}Q${at(tip * 0.65, a + 0.42)} 0 0z`;
  }
  return [{ d: leaves, fill: 'body' }];
};

const rug: Draw = (w, d) => {
  let fringe = '';
  for (let y = -d / 2 + 0.03; y < d / 2; y += 0.07) fringe += line(-w / 2, y, -w / 2 - 0.05, y) + line(w / 2, y, w / 2 + 0.05, y);
  return [{ d: fringe }, { d: rect(-w / 2, -d / 2, w, d), fill: 'light' }, { d: rect(-w / 2 + 0.09, -d / 2 + 0.09, w - 0.18, d - 0.18) }];
};

const column: Draw = (w, d) => [{ d: ellipse(0, 0, w / 2, d / 2), fill: 'body' }, { d: line(-w * 0.35, -d * 0.35, w * 0.35, d * 0.35) + line(w * 0.35, -d * 0.35, -w * 0.35, d * 0.35) }];

const stairs: Draw = (w, d) => {
  let treads = '';
  for (let y = -d / 2 + 0.26; y < d / 2 - 0.05; y += 0.26) treads += line(-w / 2, y, w / 2, y);
  return [frame(w, d, 0), { d: treads }, { d: line(0, d / 2 - 0.12, 0, -d / 2 + 0.12) + line(-0.1, -d / 2 + 0.26, 0, -d / 2 + 0.12, 0.1, -d / 2 + 0.26) }];
};

const plain: Draw = (w, d) => [frame(w, d, Math.min(w, d) * 0.12)];
const slim: Draw = (w, d) => [frame(w, d, 0), { d: line(-w / 2, 0, w / 2, 0) }];

/** Uprights and beams, the pallets on them in outline. */
const racking: Draw = (w, d) => {
  const bays = Math.max(1, Math.round(w / 2.8));
  const marks: Mark[] = [frame(w, d, 0)];
  for (let i = 0; i <= bays; i++) marks.push({ d: line(-w / 2 + (i * w) / bays, -d / 2, -w / 2 + (i * w) / bays, d / 2) });
  for (let i = 0; i < bays; i++) marks.push({ d: line(-w / 2 + (i * w) / bays, -d / 2, -w / 2 + ((i + 1) * w) / bays, d / 2) });
  return marks;
};
const boards: Draw = (w, d) => [frame(w, d, 0), ...[1, 2, 3, 4].map((i): Mark => ({ d: line(-w / 2, -d / 2 + (i * d) / 5, w / 2, -d / 2 + (i * d) / 5) }))];
const truckLift: Draw = (w, d) => [
  { d: rect(-w / 2, -d / 2, w, d * 0.62, 0.15), fill: 'body' },
  { d: rect(-w * 0.35, -d * 0.3, w * 0.7, d * 0.3, 0.08), fill: 'light' },
  { d: rect(-w * 0.3, d * 0.12, 0.12, d * 0.38) + rect(w * 0.3 - 0.12, d * 0.12, 0.12, d * 0.38) },
];
const car: Draw = (w, d) => [
  frame(w, d, w * 0.28),
  { d: rect(-w * 0.4, d * 0.1, w * 0.8, d * 0.13, 0.12), fill: 'light' },
  { d: rect(-w * 0.38, -d * 0.36, w * 0.76, d * 0.09, 0.1), fill: 'light' },
];
const trailer: Draw = (w, d) => [frame(w, d, 0.05), { d: line(-w / 2, d / 2 - 2.6, w / 2, d / 2 - 2.6) }];
const goal: Draw = (w, d) => {
  let mesh = '';
  for (let x = -w / 2 + 0.4; x < w / 2; x += 0.4) mesh += line(x, -d / 2, x, d / 2);
  for (let y = -d / 2 + 0.4; y < d / 2; y += 0.4) mesh += line(-w / 2, y, w / 2, y);
  return [{ d: rect(-w / 2, -d / 2, w, d) + mesh }];
};
const seatRows: Draw = (w, d) => {
  const rows = Math.max(1, Math.round(d / 0.8));
  let marks = '';
  for (let i = 0; i < rows; i++) marks += rect(-w / 2, -d / 2 + ((i + 0.3) * d) / rows, w, (d / rows) * 0.45, 0.05);
  return [{ d: marks, fill: 'body' }];
};
const mast: Draw = (w, d) => {
  const r = Math.min(0.5, Math.min(w, d) / 2);
  return [{ d: ellipse(0, 0, r), fill: 'body' }, { d: line(-r * 2, 0, r * 2, 0) + line(0, -r * 2, 0, r * 2) }];
};
const flatLight: Draw = (w, d) => [{ d: rect(-w / 2, -d / 2, w, d, 0.02), fill: 'light' }];
const crossed: Draw = (w, d) => [{ d: rect(-w / 2, -d / 2, w, d), dash: true }, { d: line(-w / 2, -d / 2, w / 2, d / 2) + line(w / 2, -d / 2, -w / 2, d / 2), dash: true }];

/** Large things, by id: their names say little about their shape. */
const BY_ID: Record<string, Draw> = {
  'industry.rack': racking, 'industry.pallet': boards, 'industry.forklift': truckLift, 'industry.crane': crossed, 'industry.highbay': pendant, 'light.panel': flatLight,
  'vehicle.car': car, 'vehicle.trailer': trailer, 'sport.goal': goal, 'sport.net': slim, 'sport.seats': seatRows, 'sport.floodlight': mast, 'sport.floodlight.tall': mast,
  'street.light': mast, 'site.meshfence': slim, 'site.rail': slim, 'sport.lanerope': slim, 'shop.gondola': shelf, 'shop.till': counter, 'shop.chiller': cabinet, 'farm.growbed': boards, 'school.desk': desk,
};
const LARGE = /^(industry|vehicle|sport|street|site|shop|farm|school)\./;

/** First match wins; tested against "id name". */
const RULES: [RegExp, Draw][] = [
  [/rug|carpet/i, rug],
  [/pendant|chandelier|ceiling/i, pendant],
  [/lamp|light/i, lamp],
  [/office.?chair|desk.?chair|task/i, officeChair],
  [/arm.?chair|lounge|sofa|couch|loveseat|sectional/i, sofa],
  [/chair|stool/i, chair],
  [/ottoman|pouf|cushion|pillow/i, plain],
  [/bed(?!side)/i, bed],
  [/desk/i, desk],
  [/round/i, roundTop],
  [/tv|television|media/i, screen],
  [/wardrobe|closet/i, wardrobe],
  [/book|shel(f|ves|ving)/i, shelf],
  [/night.?stand|dresser|cabinet|drawer|sideboard|chest/i, cabinet],
  [/table/i, table],
  [/toilet|wc/i, toilet],
  [/bath.?tub|^bath/i, bathtub],
  [/shower/i, shower],
  [/basin|sink|vanity/i, basin],
  [/stove|hob|cook|oven|range/i, hob],
  [/fridge|refrigerator|freezer/i, fridge],
  [/washer|washing|dryer|dishwasher/i, washer],
  [/counter|island|worktop/i, counter],
  [/planter|plant|tree|shrub|bush|flower|fern|palm/i, plant],
  [/mirror|picture|frame|art|clock|rail|curtain|blind/i, slim],
  [/stair/i, stairs],
  [/column|pillar/i, column],
];

const BY_CATEGORY: Partial<Record<CatalogCategory, Draw>> = {
  seating: chair,
  tables: table,
  dining: table,
  beds: bed,
  storage: cabinet,
  kitchen: counter,
  lighting: lamp,
  garden: plant,
  electronics: screen,
};

export function itemSymbol(def: CatalogItemDef | undefined, w: number, d: number): Mark[] {
  if (!def) return plain(w, d);
  const text = `${def.id} ${def.name}`;
  const draw = BY_ID[def.id] ?? (LARGE.test(def.id) ? plain : undefined) ?? RULES.find(([re]) => re.test(text))?.[1] ?? BY_CATEGORY[def.category] ?? plain;
  return draw(w, d);
}

/** Drawing order: rugs lie under furniture, ceiling lights hang above it. */
export function symbolLayer(def: CatalogItemDef | undefined): number {
  const text = def ? `${def.id} ${def.name}` : '';
  if (/rug|carpet/i.test(text)) return 0;
  if (def?.mount === 'ceiling' || /pendant|chandelier|ceiling/i.test(text)) return 3;
  return def?.mount === 'surface' ? 2 : 1;
}
