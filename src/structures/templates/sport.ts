import type { Id, Vec2 } from '../../types/model';
import { addHall } from '../blocks/hall';
import {
  badmintonLines, basketballLines, cricketLines, footballLines, handballLines, hockeyLines, laneLines, tennisLines, TRACK, trackLines, trackOval, volleyballLines,
} from '../blocks/markings';
import { enclose } from '../blocks/enclosure';
import { groundParking } from '../blocks/parking';
import { addStand, standDepth } from '../blocks/stands';
import { at, item, rect, Sketch, type LayoutItem, type NewMarking, type Storey } from '../layout';
import { choice, count, length, toggle, type Template, type TemplateField } from './types';

const centred = (l: number, w: number, dx = 0, dy = 0): Vec2[] => rect(dx - l / 2, dy - w / 2, dx + l / 2, dy + w / 2);

/** A goal on each end line, facing the centre. */
function goals(storey: Storey, x: number, width: number, height: number, depth: number): void {
  const params = { width, height, depth };
  item(storey, 'sport.goal', x + depth / 2, 0, 90, { params });
  item(storey, 'sport.goal', -x - depth / 2, 0, -90, { params });
}

/** Barrier round a pitch, open on the south side in the middle. */
function barrier(storey: Storey, l: number, w: number): void {
  enclose(storey, [at(-2, w / 2), at(-l / 2, w / 2), at(-l / 2, -w / 2), at(l / 2, -w / 2), at(l / 2, w / 2), at(2, w / 2)], 'rail', 1.1);
}

function floodlights(storey: Storey, l: number, w: number, tall: boolean): void {
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) item(storey, tall ? 'sport.floodlight.tall' : 'sport.floodlight', (sx * l) / 2, (sy * w) / 2, sy > 0 ? 180 + sx * -30 : sx * 30);
}

const pitchSize: TemplateField[] = [length('length', 'Pitch length', 105, 90, 120, 1), length('width', 'Pitch width', 68, 45, 90, 1)];

function footballPitch(s: Sketch, storey: Storey, L: number, W: number): void {
  s.zone('pitch', centred(L + 8, W + 8), { name: 'Football pitch' });
  s.markings.push(...footballLines(L, W));
  goals(storey, L / 2, 7.32, 2.44, 2);
  for (const x of [-1, 1]) for (const y of [-1, 1]) item(storey, 'sport.cornerflag', (x * L) / 2, (y * W) / 2);
}

export const football: Template = {
  id: 'football',
  name: 'Football pitch',
  group: 'Sport',
  hint: 'IFAB lines and goals, with a stand and floodlights',
  fields: [...pitchSize, count('rows', 'Rows in the stand', 8, 0, 20), toggle('roof', 'Roof over the stand'), toggle('lights', 'Floodlights'), toggle('parking', 'Car park', false)],
  build(p) {
    const s = new Sketch();
    const storey = s.storey(3);
    const [L, W] = [p.num('length'), p.num('width')];
    footballPitch(s, storey, L, W);
    barrier(storey, L + 12, W + 10);
    for (const x of [-1, 1]) item(storey, 'sport.dugout', x * 14, W / 2 + 3.2, 180);
    const rows = p.num('rows');
    if (rows) {
      const y = -(W / 2 + 8);
      const half = Math.min(L * 0.36, 45);
      addStand(storey, { from: at(-half, y), to: at(half, y), rows, roof: p.on('roof') && rows > 5, seatColor: 'mat.steel.blue' });
      s.zone('path', rect(-half - 2, y - standDepth({ rows }) - 2.5, half + 2, y + 2.4), { name: 'Stand base' });
    }
    if (p.on('lights')) floodlights(storey, L * 0.7, W + 18, false);
    if (p.on('parking')) groundParking(s, storey, 0, W / 2 + 26, L * 0.6, 1);
    return s.done();
  },
};

/** Four stands round a pitch with angled corners between. */
function bowl(storey: Storey, l: number, w: number, rows: number, roof: boolean, color: Id): number {
  const cut = 9; // m taken off each corner
  const [x, y] = [l / 2, w / 2];
  const stand = { rows, roof, going: 0.8, rise: rows > 20 ? 0.45 : 0.4, first: 0.9, seatColor: color };
  addStand(storey, { ...stand, from: at(-x + cut, -y), to: at(x - cut, -y) });
  addStand(storey, { ...stand, from: at(x, -y + cut), to: at(x, y - cut) });
  addStand(storey, { ...stand, from: at(x - cut, y), to: at(-x + cut, y) });
  addStand(storey, { ...stand, from: at(-x, y - cut), to: at(-x, -y + cut) });
  return standDepth(stand);
}

export const stadium: Template = {
  id: 'stadium',
  name: 'Stadium',
  group: 'Sport',
  hint: 'Football ground with roofed stands on all four sides',
  fields: [...pitchSize, count('rows', 'Rows', 20, 6, 40), toggle('roof', 'Roofs'), toggle('lights', 'Floodlights'), choice('color', 'Seats', [['mat.steel.blue', 'Blue'], ['mat.steel.signalred', 'Red'], ['mat.steel.yellow', 'Yellow'], ['mat.steel.white', 'White']])],
  build(p) {
    const s = new Sketch();
    const storey = s.storey(3);
    const [L, W] = [p.num('length'), p.num('width')];
    const rows = p.num('rows');
    footballPitch(s, storey, L, W);
    const [il, iw] = [L + 17, W + 17];
    const depth = bowl(storey, il, iw, rows, p.on('roof'), p.text('color'));
    const [ol, ow] = [il + 2 * depth + 12, iw + 2 * depth + 12];
    // the concourse is one ring, drawn as four strips so nothing lies under the pitch
    const [px, py] = [L / 2 + 4, W / 2 + 4];
    const paving = { name: 'Concourse', materialId: 'mat.concrete.cast', height: 0.02 };
    s.zone('court', rect(-ol / 2, -ow / 2, ol / 2, -py), paving);
    s.zone('court', rect(-ol / 2, py, ol / 2, ow / 2), paving);
    s.zone('court', rect(-ol / 2, -py, -px, py), paving);
    s.zone('court', rect(px, -py, ol / 2, py), paving);
    for (const x of [-1, 1]) item(storey, 'sport.dugout', x * 14, W / 2 + 5.4, 180);
    if (p.on('lights')) floodlights(storey, ol - 6, ow - 6, true);
    return s.done();
  },
};

interface Court {
  id: string;
  name: string;
  hint: string;
  /** Playing area and the run-off round it. */
  play: [number, number];
  runoff: [number, number];
  lines: () => NewMarking[];
  equip: (storey: Storey, dx: number, dy: number) => void;
  surface: Id;
  surround?: Id;
  wood?: Id;
  hallHeight: number;
}

const net = (storey: Storey, x: number, y: number, width: number, height: number, drop: number) =>
  item(storey, 'sport.net', x, y, 90, { params: { width, height, drop } });

/** Courts that differ only in size, lines and equipment. */
const COURTS: Court[] = [
  {
    id: 'basketball', name: 'Basketball court', hint: 'FIBA 28 × 15 m with hoops', play: [28, 15], runoff: [2, 2], lines: basketballLines, surface: 'mat.sport.blue', surround: 'mat.sport.green', wood: 'mat.wood.oak', hallHeight: 8,
    equip: (st, x, y) => {
      item(st, 'sport.hoop', x + 13.67, y, 90);
      item(st, 'sport.hoop', x - 13.67, y, -90);
    },
  },
  {
    id: 'tennis', name: 'Tennis court', hint: 'ITF 23.77 × 10.97 m with full run-off', play: [23.77, 10.97], runoff: [6.4, 3.66], lines: tennisLines, surface: 'mat.sport.blue', surround: 'mat.sport.green', hallHeight: 9,
    equip: (st, x, y) => net(st, x, y, 12.8, 1.07, 1.07),
  },
  {
    id: 'volleyball', name: 'Volleyball court', hint: 'FIVB 18 × 9 m', play: [18, 9], runoff: [6, 4], lines: volleyballLines, surface: 'mat.sport.blue', surround: 'mat.sport.green', wood: 'mat.wood.oak', hallHeight: 9,
    equip: (st, x, y) => net(st, x, y, 11, 2.43, 1),
  },
  {
    id: 'badminton', name: 'Badminton court', hint: 'BWF 13.4 × 6.1 m', play: [13.4, 6.1], runoff: [2, 2], lines: badmintonLines, surface: 'mat.sport.green', wood: 'mat.wood.oak', hallHeight: 9,
    equip: (st, x, y) => net(st, x, y, 6.1, 1.55, 0.76),
  },
  {
    id: 'handball', name: 'Handball court', hint: 'IHF 40 × 20 m, also for futsal', play: [40, 20], runoff: [2, 1.5], lines: handballLines, surface: 'mat.sport.blue', surround: 'mat.sport.green', wood: 'mat.wood.oak', hallHeight: 8,
    equip: (st, x, y) => {
      const params = { width: 3, height: 2, depth: 1 };
      item(st, 'sport.goal', x + 20.5, y, 90, { params });
      item(st, 'sport.goal', x - 20.5, y, -90, { params });
    },
  },
];

function courtTemplate(c: Court): Template {
  const [cl, cw] = [c.play[0] + 2 * c.runoff[0], c.play[1] + 2 * c.runoff[1]];
  return {
    id: c.id,
    name: c.name,
    group: 'Sport',
    hint: c.hint,
    fields: [
      count('courts', 'Courts side by side', 1, 1, 8),
      ...(c.wood ? [toggle('hall', 'Inside a sports hall')] : []),
      count('rows', 'Rows in the stand', 0, 0, 12),
      toggle('lights', 'Floodlights outdoors', false),
    ],
    build(p) {
      const s = new Sketch();
      const n = p.num('courts');
      const rows = p.num('rows');
      const total = n * cw;
      const indoor = !!c.wood && p.on('hall');
      const stand = rows ? standDepth({ rows }) + 1.2 : 0;
      const centres = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * cw);
      let storey: Storey;
      let shift = 0;
      if (indoor) {
        const [w, l] = [total + stand + 1, cl + 1];
        // the frames always span the shorter way; turn the courts with the hall
        const along = l >= w;
        const hall = addHall(s, {
          length: Math.max(l, w), width: Math.min(l, w), height: c.hallHeight + 1, bay: 5.5, frame: 'truss', name: 'Sports hall', outside: 'mat.brick.red', inside: 'mat.paint.white', floor: c.wood!, steel: 'mat.steel.white',
          rooflights: true, innerRows: 0,
        });
        storey = hall.storey;
        shift = stand / 2;
        hall.walls.south.openings.push({ kind: 'door', at: 2.5, width: 1.8, height: 2.2, style: 'glazed' });
        const long = hall.walls.north;
        const windows = Math.floor(Math.max(l, w) / 5.5);
        for (let i = 0; i < windows; i++) long.openings.push({ kind: 'window', at: (i + 0.5) * (Math.max(l, w) / windows), width: 3.4, height: 1.6, sill: c.hallHeight - 2.6, style: 'picture' });
        const inner = new Sketch();
        const sub = inner.storey(1);
        for (const y of centres) {
          c.equip(sub, 0, y + shift);
          sub.markings.push(...c.lines().map((m) => moved(m, 0, y + shift)));
        }
        if (rows) addStand(sub, { from: at(-cl / 2 + 1, -total / 2 + shift - 0.6), to: at(cl / 2 - 1, -total / 2 + shift - 0.6), rows, seatColor: 'mat.steel.blue' });
        mergeTurned(storey, sub, !along);
        return s.done();
      }
      storey = s.storey(3);
      for (const y of centres) {
        c.equip(storey, 0, y);
        const lines = c.lines();
        // the playing area is painted, the run-off is the ground colour of the court
        if (c.surround) s.markings.push(paintedArea(c, y));
        s.markings.push(...lines.map((m) => moved(m, 0, y)));
      }
      s.zone('court', centred(cl, total), { name: c.name, materialId: c.surround ?? c.surface });
      if (c.id === 'tennis' || c.id === 'handball') enclose(storey, [at(-1, total / 2), at(-cl / 2, total / 2), at(-cl / 2, -total / 2), at(cl / 2, -total / 2), at(cl / 2, total / 2), at(1, total / 2)], 'mesh', 3);
      if (rows) addStand(storey, { from: at(-cl / 2 + 1, -total / 2 - 1.5), to: at(cl / 2 - 1, -total / 2 - 1.5), rows, seatColor: 'mat.steel.blue' });
      if (p.on('lights')) floodlights(storey, cl * 0.8, total + 3, false);
      return s.done();
    },
  };
}

const COURT_PAINT: Record<string, string> = { 'mat.sport.blue': '#2f6294', 'mat.sport.green': '#44765a' };
const paintedArea = (c: Court, y: number): NewMarking => ({ name: 'Playing area', points: centred(c.play[0], c.play[1], 0, y), closed: true, filled: true, width: 0, color: COURT_PAINT[c.surface] ?? '#2f6294' });

const moved = (m: NewMarking, dx: number, dy: number): NewMarking => ({ ...m, points: m.points.map((p) => at(p.x + dx, p.y + dy)) });

/** Adds one storey's contents to another, turned a quarter if asked. */
function mergeTurned(to: Storey, from: Storey, quarter: boolean): void {
  const turn = <T extends Vec2>(p: T): T => (quarter ? { ...p, x: -p.y, y: p.x } : p);
  const q = quarter ? Math.PI / 2 : 0;
  to.markings.push(...from.markings.map((m) => ({ ...m, points: m.points.map(turn) })));
  to.items.push(...from.items.map((i): LayoutItem => ({ ...turn(i), turn: i.turn + q })));
  const t3 = (v: { x: number; y: number; z: number }) => (quarter ? { x: -v.z, y: v.y, z: v.x } : v);
  to.members.push(...from.members.map((m) => ({ ...m, from: t3(m.from), to: t3(m.to), rotation: m.from.x === m.to.x && m.from.z === m.to.z ? (m.rotation ?? 0) + q : m.rotation })));
}

export const hockey: Template = {
  id: 'hockey',
  name: 'Hockey pitch',
  group: 'Sport',
  hint: 'FIH 91.4 × 55 m on blue turf',
  fields: [count('rows', 'Rows in the stand', 5, 0, 20), toggle('lights', 'Floodlights'), choice('turf', 'Turf', [['mat.sport.turfblue', 'Blue'], ['mat.ground.grass', 'Green']])],
  build(p) {
    const s = new Sketch();
    const storey = s.storey(3);
    s.zone('court', centred(101.4, 63), { name: 'Hockey pitch', materialId: p.text('turf') });
    s.markings.push(...hockeyLines());
    goals(storey, 45.7, 3.66, 2.14, 1.2);
    barrier(storey, 101.4, 63);
    if (p.num('rows')) addStand(storey, { from: at(-30, -34), to: at(30, -34), rows: p.num('rows'), seatColor: 'mat.steel.white' });
    if (p.on('lights')) floodlights(storey, 74, 67, false);
    for (const x of [-1, 1]) item(storey, 'sport.dugout', x * 12, 29.6, 180);
    return s.done();
  },
};

export const cricket: Template = {
  id: 'cricket',
  name: 'Cricket ground',
  group: 'Sport',
  hint: '22-yard pitch, creases, inner circle and boundary',
  fields: [length('radius', 'Boundary from the centre', 65, 45, 82, 1), count('rows', 'Rows in the stand', 6, 0, 20), toggle('pavilion', 'Pavilion')],
  build(p) {
    const s = new Sketch();
    const r = p.num('radius');
    const storey = s.storey(3.2);
    const oval = Array.from({ length: 72 }, (_, i) => at(Math.cos((i / 36) * Math.PI) * (r + 3), Math.sin((i / 36) * Math.PI) * (r + 3)));
    s.zone('pitch', oval, { name: 'Outfield' });
    // the square: cut shorter and rolled, so paler
    s.markings.push({ name: 'Cut strip', points: centred(20.12 + 2.44, 3.05), closed: true, filled: true, width: 0, color: '#b3a573' }, ...cricketLines(r));
    for (const x of [-1, 1]) item(storey, 'sport.stumps', x * 10.06, 0, 90);
    for (const x of [-1, 1]) item(storey, 'sport.sightscreen', x * (r + 5), 0, x > 0 ? 90 : -90);
    if (p.num('rows')) addStand(storey, { from: at(-28, -r - 7), to: at(28, -r - 7), rows: p.num('rows'), seatColor: 'mat.steel.white' });
    if (p.on('pavilion')) pavilion(s, storey, 0, r + 14, 22, 9);
    return s.done();
  },
};

/** Small clubhouse facing north. */
function pavilion(s: Sketch, storey: Storey, cx: number, cy: number, l: number, w: number): void {
  const [x0, y0, x1, y1] = [cx - l / 2, cy - w / 2, cx + l / 2, cy + w / 2];
  const look = { thickness: 0.25, height: storey.height };
  const corners = rect(x0, y0, x1, y1);
  corners.forEach((c, i) => storey.walls.push({ start: c, end: corners[(i + 1) % 4], ...look, left: 'mat.paint.white', right: 'mat.brick.red', openings: [] }));
  const [north, east, , west] = storey.walls.slice(-4);
  for (let i = 0; i < 5; i++) north.openings.push(i === 2 ? { kind: 'door', at: l / 2, width: 2.4, height: 2.3, style: 'glazed' } : { kind: 'window', at: ((i + 0.5) / 5) * l, width: 2.2, height: 1.4, sill: 0.8, style: 'grid' });
  east.openings.push({ kind: 'window', at: w / 2, width: 1.6, height: 1.2, sill: 1 });
  west.openings.push({ kind: 'window', at: w / 2, width: 1.6, height: 1.2, sill: 1 });
  storey.rooms.push({ at: at(cx, cy), name: 'Clubhouse', floor: 'mat.wood.oak', ceiling: 'mat.paint.white' });
  s.site.roof = { kind: 'hip', pitchDeg: 25, overhang: 0.7, materialId: 'mat.roof.clay' };
  s.site.facadeMaterialId = 'mat.brick.red';
  s.zone('deck', rect(x0, y0 - 2.6, x1, y0 - 0.15), { name: 'Veranda' });
  for (const k of [-0.3, 0.3]) item(storey, 'light.panel', cx + k * l, cy, 0);
}

export const athletics: Template = {
  id: 'athletics',
  name: 'Athletics track',
  group: 'Sport',
  hint: '400 m oval with lanes and a football pitch inside',
  fields: [count('lanes', 'Lanes', 8, 4, 10), toggle('field', 'Football pitch inside'), count('rows', 'Rows in the stand', 10, 0, 25), toggle('lights', 'Floodlights')],
  build(p) {
    const s = new Sketch();
    const storey = s.storey(3);
    const lanes = p.num('lanes');
    const outer = lanes * TRACK.lane + 1;
    const h = TRACK.straight / 2;
    const yOut = TRACK.radius + outer;
    // the track is a ring: cut in two halves, so the infield keeps its own ground
    const ring = [trackOval(outer, 40), trackOval(-0.3, 40)];
    const halves = [0, 1].map((k) => {
      const [o, i] = ring.map((r) => (k ? [...r.slice(41), r[0]] : r.slice(0, 42)));
      return [...o, ...i.reverse()];
    });
    halves.forEach((b) => s.zone('court', b, { name: 'Running track', materialId: 'mat.sport.track' }));
    // run-up and overrun of the home straight
    s.zone('court', rect(h - 100 - 5, TRACK.radius - 0.3, -h - Math.sqrt(yOut ** 2 - TRACK.radius ** 2) + 1.5, yOut), { name: 'Start of the straight', materialId: 'mat.sport.track' });
    s.markings.push(...trackLines(lanes));
    s.zone('pitch', trackOval(-0.3, 40), { name: 'Infield' });
    if (p.on('field')) {
      s.markings.push(...footballLines(105, 68));
      goals(storey, 52.5, 7.32, 2.44, 2);
    }
    const rows = p.num('rows');
    if (rows) {
      const y = yOut + 4;
      addStand(storey, { from: at(42, y), to: at(-42, y), rows, roof: rows > 5, seatColor: 'mat.steel.blue' });
      s.zone('path', rect(-44, yOut + 0.4, 44, y + standDepth({ rows }) + 2), { name: 'Stand base' });
    }
    if (p.on('lights')) floodlights(storey, 120, 2 * yOut + 8, true);
    return s.done();
  },
};

export const swimming: Template = {
  id: 'swimming',
  name: 'Swimming pool',
  group: 'Sport',
  hint: '50 or 25 m pool with lanes, blocks and terraces',
  fields: [choice('length', 'Length', [['50', '50 m'], ['25', '25 m']]), count('lanes', 'Lanes', 8, 4, 10), length('depth', 'Depth', 2, 1.2, 3, 0.1), count('rows', 'Rows in the stand', 5, 0, 16)],
  build(p) {
    const s = new Sketch();
    const storey = s.storey(3);
    const L = Number(p.text('length'));
    const lanes = p.num('lanes');
    const lane = 2.5;
    const W = lanes * lane;
    s.zone('pool', centred(L, W), { name: 'Pool', height: p.num('depth'), materialId: 'mat.tile.square' });
    const [dl, dw] = [L / 2 + 6, W / 2 + 5];
    const paving = { name: 'Pool deck', materialId: 'mat.paving.limestone', height: 0.06 };
    const [ix, iy] = [L / 2 + 0.34, W / 2 + 0.34];
    s.zone('patio', rect(-dl, -dw, dl, -iy), paving);
    s.zone('patio', rect(-dl, iy, dl, dw), paving);
    s.zone('patio', rect(-dl, -iy, -ix, iy), paving);
    s.zone('patio', rect(ix, -iy, dl, iy), paving);
    s.markings.push(...laneLines(L, lanes, lane));
    for (let i = 0; i <= lanes; i++) if (i && i < lanes) item(storey, 'sport.lanerope', 0, -W / 2 + i * lane, 0, { z: -0.15, params: { width: L - 0.2 } });
    for (let i = 0; i < lanes; i++) item(storey, 'sport.startblock', -L / 2 - 0.42, -W / 2 + (i + 0.5) * lane, -90);
    if (p.num('rows')) addStand(storey, { from: at(-L / 2 + 2, -dw - 0.5), to: at(L / 2 - 2, -dw - 0.5), rows: p.num('rows'), seatColor: 'mat.steel.blue' });
    for (let i = 0; i < Math.floor(L / 6); i++) item(storey, 'sun.lounger', -L / 2 + 3 + i * 6, dw - 1.6, 180);
    const [fx, fy] = [dl + 1, dw + 1];
    if (p.num('rows')) {
      enclose(storey, [at(-2, fy), at(-fx, fy), at(-fx, -fy)], 'mesh', 1.8);
      enclose(storey, [at(fx, -fy), at(fx, fy), at(2, fy)], 'mesh', 1.8);
    } else enclose(storey, [at(-2, fy), at(-fx, fy), at(-fx, -fy), at(fx, -fy), at(fx, fy), at(2, fy)], 'mesh', 1.8);
    return s.done();
  },
};

export const courts = COURTS.map(courtTemplate);
