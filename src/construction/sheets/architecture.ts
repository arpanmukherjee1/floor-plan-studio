import { findMaterial } from '../../catalog/materials';
import { openingCenter } from '../../geometry/openings';
import { polygonCentroid } from '../../geometry/rooms';
import { formatLength } from '../../geometry/units';
import { add, dist, dot, normalize, perp, scale, sub } from '../../geometry/vec';
import { area as areaOf, boundsOf } from '../../site/geometry/polygon';
import type { Storey } from '../../services/house';
import type { SiteZoneKind, Vec2 } from '../../types/model';
import { chooseCuts, compass, cutMarks, drawElevation, drawSection, elevationBounds, LEVEL_ROOM, sectionBounds, type Facing } from '../kit/elevation';
import { drawingArea, fitDrawing, fitScale, SCALES, type Rect } from '../kit/paper';
import { ACCENT, GREY, PALE } from '../kit/pen';
import { area, blockWalls, DIM_ROOM, dimensions, drawPlan, roomLabels, storeyBounds } from '../kit/plan';
import type { Sheet, SheetDef } from '../kit/sheet';
import type { DrawingModel } from '../model';
import type { SetOptions } from '../options';
import { planSheets, sizeOf } from './planSheets';

export function coverSheet(model: DrawingModel, options: SetOptions, list: () => SheetDef[]): SheetDef {
  return {
    number: 'A-001', title: 'Cover sheet and drawing index', paper: options.paper,
    draw: (s) => {
      const { pen, area: a } = s;
      const { project, rules, storeys } = model;
      pen.block(project.name || 'Untitled', a.x, a.y + 4, a.w, { size: 9, bold: true });
      pen.text('Construction drawings', { x: a.x, y: a.y + 21 }, { size: 4.5, color: GREY });
      pen.line({ x: a.x, y: a.y + 25 }, { x: a.x + a.w - 4, y: a.y + 25 }, { width: 0.5 });
      const colW = (a.w - 12) / 2;
      let y = a.y + 32;
      pen.text('Drawings', { x: a.x, y }, { size: 3.6, bold: true });
      y += 3;
      const sheets = list();
      const row = Math.min(5.4, (a.h - 45) / (sheets.length + 1));
      sheets.forEach((d, i) => {
        const ty = y + row * (i + 0.75);
        pen.text(d.number, { x: a.x, y: ty }, { size: 2.6, bold: true });
        pen.text(d.title, { x: a.x + 18, y: ty }, { size: 2.6 });
        pen.text(d.scale ? `1:${d.scale}` : '-', { x: a.x + colW - 14, y: ty }, { size: 2.4, color: GREY, align: 'right' });
        pen.text(d.paper, { x: a.x + colW, y: ty }, { size: 2.4, color: GREY, align: 'right' });
        pen.line({ x: a.x, y: ty + row * 0.25 }, { x: a.x + colW, y: ty + row * 0.25 }, { width: 0.08, color: PALE });
      });

      const x = a.x + colW + 10;
      y = a.y + 32;
      const head = (t: string) => {
        pen.text(t, { x, y }, { size: 3.6, bold: true });
        y += 2.5;
      };
      const line = (k: string, v: string) => {
        pen.text(k, { x, y: y + 2.4 }, { size: 2.5, color: GREY });
        y = Math.max(pen.block(v, x + 46, y + 0.5, colW - 46, { size: 2.5 }), y + 3.6) + 0.5;
      };
      head('The building');
      const u = project.settings.units;
      for (const st of storeys) line(st.floor.name, `${area(st.area, u)} in ${st.rooms.length} room${st.rooms.length === 1 ? '' : 's'}, clear height ${formatLength(st.floor.height, u)}`);
      line('Floor area', area(storeys.reduce((t, st) => t + st.area, 0), u));
      line('Footprint', area(storeys[0]?.outlines.reduce((t, o) => t + areaOf(o), 0) ?? 0, u));
      line('Roof', model.roof.assumed ? 'flat (assumed, none is set in the project)' : `${project.site.roof.kind}${model.roof.kind === 'pitched' ? `, ${project.site.roof.pitchDeg}°` : ''}`);
      y += 5;
      head(`Rules followed: ${rules.name}`);
      for (const b of rules.basis) line(b.topic, b.standard);
      y += 5;
      head('General notes');
      GENERAL.forEach((n, i) => {
        pen.text(`${i + 1}`, { x, y: y + 2 }, { size: 2.3, color: GREY });
        y = pen.block(n, x + 5, y, colW - 5, { size: 2.4 }) + 0.9;
      });
      if (model.servicesProposed) s.note('Services were proposed while exporting. Open the Services panel to generate them in the project and change them.');
      s.note('Sheets are to scale when printed at 100 % on the paper named in the title block. Check the scale bar after printing.');
    },
  };
}

const GENERAL = [
  'These drawings are a draft made by rules of thumb from a floor plan. They do not replace design by qualified professionals, calculations, site investigation or approval by the authorities.',
  'Dimensions are in millimetres unless marked otherwise, levels in metres above the ground floor finish. Do not scale from the drawings; check all dimensions on site.',
  'Read every drawing together with the others. Where they disagree, ask before building.',
  'Foundations are drawn without knowledge of the ground. A site investigation and an engineer must confirm depth, width and reinforcement.',
  'Electrical, water, gas and drainage work is to be done, tested and certified by licensed trades.',
  'Positions and depths of public mains and sewers are assumed. Obtain records from the utilities and dig trial holes.',
  'Openings through fire-separating or load-bearing parts need the engineer\'s approval and fire stopping.',
];

const ZONE_FILL: Record<SiteZoneKind, string> = {
  lawn: '#e9f0e0', patio: '#eceae5', deck: '#ecdfcf', path: '#eeece8', driveway: '#dfe0e2', bed: '#dbe6cf', gravel: '#efede6', pool: '#cfe5ef',
  pitch: '#dcebd0', court: '#ead9cf', road: '#d5d6d9',
};

export function siteSheet(model: DrawingModel, options: SetOptions): SheetDef {
  const { house } = model;
  const box = boundsOf([...house.plot, ...model.storeys.flatMap((x) => x.outlines.flat())]);
  const fit = fitDrawing(sizeOf(box), 14, options.paper, null, 500);
  return {
    number: 'A-002', title: 'Site plan', paper: fit.paper, scale: fit.scale, north: true,
    draw: (s) => {
      const { pen } = s;
      const v = s.view(box);
      const { site, settings } = model.project;
      const inside = (z: Vec2[]) => z.length > 2;
      pen.clip(house.plot.map(v.p), () => {
        pen.poly(house.plot.map(v.p), null, '#f6f8f2');
        for (const z of [...site.zones].filter((q) => inside(q.boundary)).sort((a, b) => areaOf(b.boundary) - areaOf(a.boundary))) {
          pen.poly(z.boundary.map(v.p), { width: 0.13, color: GREY }, ZONE_FILL[z.kind] ?? '#eeeeee');
          s.use({ name: ZONE_NAMES[z.kind] ?? z.kind, fill: ZONE_FILL[z.kind] });
        }
        for (const m of site.markings ?? []) pen.poly(m.points.map(v.p), { width: Math.max(0.1, m.width * v.k), color: '#ffffff' }, undefined, m.closed);
      });
      pen.poly(house.plot.map(v.p), { width: 0.5, color: ACCENT, dash: [6, 1.5, 1, 1.5] });
      s.use({ name: house.plotKnown ? 'Plot boundary, as drawn' : 'Plot boundary, assumed', line: { width: 0.5, color: ACCENT, dash: [3, 1, 0.8, 1] } });
      for (const f of site.fences) {
        pen.path(f.points.map(v.p), { width: 0.35 });
        s.use({ name: 'Fence, wall or hedge', line: { width: 0.35 } });
      }
      const roofs = model.roof.pitched.flatMap((r) => r.eaves);
      for (const [a, b] of roofs) pen.line(v.xy(a.x, a.z), v.xy(b.x, b.z), { width: 0.18, dash: [2, 1] });
      for (const o of model.storeys[0]?.outlines ?? []) {
        const pts = o.map(v.p);
        pen.poly(pts, { width: 0.5 }, '#d3d6db');
        pen.hatch(pts, 3, 45);
        s.use({ name: 'New building', fill: '#d3d6db' });
        for (const p of pts) s.labels.block({ x: p.x - 1, y: p.y - 1, w: 2, h: 2 });
        const c = v.p(polygonCentroid(o));
        s.label(`${model.project.name || 'Building'}\n${area(areaOf(o), settings.units)}\n${model.storeys.length} storey${model.storeys.length > 1 ? 's' : ''}`, c, { size: 3, bold: true, box: true });
        plotDistances(s, v, o, house.plot);
      }
      if (house.frontDoor) {
        const at = v.p(add(house.frontDoor.at, scale(house.street, 0.4)));
        const from = { x: at.x + house.street.x * 6, y: at.y + house.street.y * 6 };
        pen.arrow(from, at, { width: 0.3 }, 2.4);
        s.label('Entrance', { x: from.x + house.street.x * 2, y: from.y + house.street.y * 2 }, { size: 2.4 });
      }
      for (const z of [...site.zones].sort((a, b) => areaOf(b.boundary) - areaOf(a.boundary)))
        if (inside(z.boundary) && areaOf(z.boundary) * v.k * v.k > 120) s.label(z.name, v.p(polygonCentroid(z.boundary)), { size: 2.2, color: '#4b5563', reach: 12 });
      const edge = Math.max(...house.plot.map((p) => dot(p, house.street)));
      const mid = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
      const st = v.p(add(mid, scale(house.street, edge - dot(mid, house.street))));
      pen.text('STREET SIDE', { x: st.x + house.street.x * 6, y: st.y + house.street.y * 5 + 1 }, { size: 3, align: 'center', color: GREY, angle: house.street.x ? 90 : 0 });
      s.note(
        house.plotKnown ? 'The boundary is drawn round the fences and garden areas of the project. Compare it with the title plan or a land survey.' : 'No plot is drawn in the project. The boundary shown is assumed at 5 m round the building.',
        'Ground levels are not surveyed. The ground is taken as level, 50 mm below the ground floor finish.',
      );
    },
  };
}

const ZONE_NAMES: Record<SiteZoneKind, string> = {
  lawn: 'Lawn', patio: 'Paved terrace', deck: 'Timber deck', path: 'Path', driveway: 'Driveway', bed: 'Planting', gravel: 'Gravel', pool: 'Pool',
  pitch: 'Sports pitch', court: 'Sports court', road: 'Road or yard',
};

/** Distance from the building to the boundary on all four sides. */
function plotDistances(s: Sheet, v: ReturnType<Sheet['view']>, outline: Vec2[], plot: Vec2[]): void {
  const b = boundsOf(outline);
  const p = boundsOf(plot);
  const mid = { x: b.minX + (b.maxX - b.minX) * 0.3, y: b.minY + (b.maxY - b.minY) * 0.3 };
  const pairs: [Vec2, Vec2][] = [
    [{ x: mid.x, y: b.minY }, { x: mid.x, y: p.minY }], [{ x: mid.x, y: b.maxY }, { x: mid.x, y: p.maxY }],
    [{ x: b.minX, y: mid.y }, { x: p.minX, y: mid.y }], [{ x: b.maxX, y: mid.y }, { x: p.maxX, y: mid.y }],
  ];
  for (const [a, e] of pairs) {
    if (dist(a, e) < 0.3) continue;
    const [q, r] = [v.p(a), v.p(e)];
    s.pen.arrow(q, r, { width: 0.13 }, 1.4);
    s.pen.arrow(r, q, { width: 0.13 }, 1.4);
    s.label(formatLength(dist(a, e), s.model.project.settings.units), { x: (q.x + r.x) / 2, y: (q.y + r.y) / 2 }, { size: 2.2, box: true });
  }
}

export function floorPlanSheets(model: DrawingModel, options: SetOptions): SheetDef[] {
  const cuts = chooseCuts(model);
  return model.storeys.flatMap((st, i) =>
    planSheets(options, { number: `A-1${i + 1}0`, title: `Floor plan - ${st.floor.name}`, box: storeyBounds(st), room: DIM_ROOM + 6 }, (s, v) => {
      drawPlan(s, v, st, { furniture: 'full' });
      blockWalls(s, v, st);
      dimensions(s, v, st);
      cutMarks(s, v, model, cuts, DIM_ROOM + 1);
      openingTags(s, v, st);
      roomLabels(s, v, st, { detail: true });
      s.use({ name: 'Door, see door schedule', symbol: TAG_DOOR });
      s.use({ name: 'Window, see window schedule', symbol: TAG_WINDOW });
      s.use({ name: 'Wall, cut', fill: '#4a4d54' });
      s.note(
        'Overall dimensions run to the outside faces of the walls; rows closest to the building give openings and piers.',
        'Room sizes are clear between wall faces before plaster and tiles.',
        'Furniture shows how rooms can be used and is not part of the building contract.',
      );
    }),
  );
}

const TAG_DOOR = [{ d: 'M-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0z' }];
const TAG_WINDOW = [{ d: 'M-3 0L-1.5 -2.5H1.5L3 0L1.5 2.5H-1.5z' }];

/** Round tags for doors, six-sided ones for windows. */
function openingTags(s: Sheet, v: ReturnType<Sheet['view']>, st: Storey): void {
  for (const o of st.floor.openings) {
    const w = st.floor.walls.find((x) => x.id === o.hostWallId);
    const tag = s.model.tags.get(o.id);
    if (!w || !tag) continue;
    const n = perp(normalize(sub(w.end, w.start)));
    const c = v.p(openingCenter(w, o.offset));
    const off = (w.thickness / 2) * v.k + 3.4;
    const r = s.labels.place(c, 5.4, 5.2, [scale(n, off), scale(n, -off), scale(n, off + 3), scale(n, -off - 3)], s.area, 16);
    if (!r) continue;
    const at = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    s.pen.marks(o.kind === 'window' ? TAG_WINDOW : TAG_DOOR, at, 0, 0.95, { width: 0.18 }, '#ffffff');
    s.pen.text(tag, at, { size: 1.9, align: 'center', valign: 'middle', bold: true });
  }
}

/** Two drawings above each other, or four in a square, all at one scale. */
function grid(a: Rect, cols: number, rows: number): Rect[] {
  const [w, h] = [a.w / cols, a.h / rows];
  return Array.from({ length: cols * rows }, (_, i) => ({ x: a.x + (i % cols) * w, y: a.y + Math.floor(i / cols) * h, w, h }));
}

export function elevationSheets(model: DrawingModel, options: SetOptions): SheetDef[] {
  const sides: Facing[] = ['south', 'east', 'north', 'west'];
  const north = model.project.site.northDeg;
  return stacked(options, sides.map((f) => ({ key: f, box: elevationBounds(model, f) })), 'A-200', 'Elevations', (s, f, v, cell) => {
    drawElevation(s, v, f);
    s.caption(`${compass(f, north)} elevation`, cell.x + 4, cell.y + cell.h - 9, v.scale);
    s.note(...(s.notes.length ? [] : [
      `Walls: ${findMaterial(model.project.materials, model.project.site.facadeMaterialId)?.name ?? 'render'}. ${model.roof.kind === 'pitched' ? `Roof: ${findMaterial(model.project.materials, model.project.site.roof.materialId)?.name ?? 'tiles'}, ${model.project.site.roof.pitchDeg}° pitch.` : model.roof.assumed ? 'No roof is set in the project; a flat one is assumed.' : 'Flat roof with parapet.'}`,
      'Levels in metres above the ground floor finish.',
    ]));
  });
}

export function sectionSheets(model: DrawingModel, options: SetOptions): SheetDef[] {
  return stacked(options, chooseCuts(model).map((c) => ({ key: c, box: sectionBounds(model, c) })), 'A-300', 'Sections', (s, cut, v, cell) => {
    drawSection(s, v, cut);
    s.caption(`Section ${cut.name}-${cut.name}`, cell.x + 4, cell.y + cell.h - 9, v.scale);
    s.use({ name: 'Wall, cut', fill: '#4a4d54' });
    s.use({ name: 'Concrete', fill: '#a9adb4' });
    s.use({ name: 'Ground', fill: '#f1ece4' });
    if (model.roof.kind === 'pitched') s.use({ name: 'Rafters with covering', fill: '#d9c7a8' }), s.use({ name: 'Insulation over the ceiling', fill: '#f3e2b8' });
    if (!s.notes.length) s.note('Cut positions are marked on the floor plans.', 'Slab, roof and foundation thicknesses are assumed until the engineer has sized them.');
  });
}

/** Puts drawings of one kind on as few sheets as their scale allows. */
function stacked<T>(options: SetOptions, items: { key: T; box: ReturnType<typeof boundsOf> }[], number: string, title: string, draw: (s: Sheet, key: T, v: ReturnType<Sheet['view']>, cell: Rect) => void): SheetDef[] {
  const w = Math.max(...items.map((i) => i.box.maxX - i.box.minX));
  const h = Math.max(...items.map((i) => i.box.maxY - i.box.minY));
  const room = { w: LEVEL_ROOM + 16, h: 24 };
  const layouts = [[2, 2], [1, 2], [2, 1], [1, 1]].filter(([c, r]) => c * r <= Math.max(2, items.length));
  const a = drawingArea(options.paper);
  const wanted = options.scale ?? 100;
  const rate = ([c, r]: number[]) => fitScale({ w, h }, { w: a.w / c - room.w, h: a.h / r - room.h }, SCALES.filter((x) => x >= 50));
  // most drawings per sheet that still reach the wanted scale; else the one with the best scale
  const pick = layouts.find((l) => rate(l) <= wanted) ?? layouts.reduce((x, y) => (rate(y) < rate(x) ? y : x));
  const scaleN = Math.max(rate(pick), options.scale ?? 0);
  const per = pick[0] * pick[1];
  const sheets = Math.ceil(items.length / per);
  return Array.from({ length: sheets }, (_, n) => ({
    number: `${number.slice(0, -1)}${n + 1}`, title: sheets > 1 ? `${title} ${n + 1}/${sheets}` : title, paper: options.paper, scale: scaleN,
    draw: (s: Sheet) => {
      const cells = grid(s.area, pick[0], pick[1]);
      items.slice(n * per, (n + 1) * per).forEach(({ key, box }, i) => {
        const c = cells[i];
        const v = s.view(box, scaleN, { x: c.x + 8, y: c.y + 2, w: c.w - LEVEL_ROOM - 4, h: c.h - 16 });
        draw(s, key, v, c);
      });
    },
  }));
}

export function roofSheet(model: DrawingModel, options: SetOptions): SheetDef[] {
  const { roof } = model;
  const eaves = roof.pitched.flatMap((r) => r.slopes.flatMap((x) => x.points.map((p) => ({ x: p.x, y: p.z }))));
  const box = boundsOf([...roof.outlines.flat(), ...eaves]);
  const ground = model.house.ground;
  return planSheets(options, { number: 'A-400', title: 'Roof plan', box, room: 20 }, (s, v) => {
    const { pen } = s;
    const settings = model.project.site.roof;
    if (roof.kind === 'pitched') {
      for (const r of roof.pitched) {
        for (const q of r.slopes) {
          const pts = q.points.map((p) => v.xy(p.x, p.z));
          pen.poly(pts, { width: 0.18 }, '#ecebe8');
          const c = polygonCentroid(q.points.map((p) => ({ x: p.x, y: p.z })));
          const d = normalize(sub(q.eave[1], q.eave[0]));
          // eaves run so that the outside is on the right: water flows that way
          const out = { x: d.y, y: -d.x };
          const a = v.p(c);
          pen.arrow({ x: a.x - out.x * 5, y: a.y - out.y * 5 }, { x: a.x + out.x * 5, y: a.y + out.y * 5 }, { width: 0.25 }, 2);
          s.labels.block({ x: a.x - 5, y: a.y - 5, w: 10, h: 10 });
          s.label(`${Math.round((q.pitch * 180) / Math.PI)}°`, { x: a.x + 5, y: a.y }, { size: 2.6 });
        }
        for (const [a, b] of r.ridges) pen.line(v.xy(a.x, a.z), v.xy(b.x, b.z), { width: 0.5 });
        for (const [a, b] of r.eaves) pen.line(v.xy(a.x, a.z), v.xy(b.x, b.z), { width: 0.35, color: '#0e8a8a' });
      }
      s.use({ name: 'Ridge, hip or valley', line: { width: 0.5 } });
      s.use({ name: 'Gutter', line: { width: 0.35, color: '#0e8a8a' } });
      s.note(`Covering: ${findMaterial(model.project.materials, settings.materialId)?.name ?? 'tiles'} on battens and breathable membrane, ${settings.pitchDeg}° pitch, ${Math.round(settings.overhang * 1000)} mm overhang.`);
    } else {
      for (const o of roof.outlines) {
        pen.poly(o.map(v.p), { width: 0.35 }, '#ecebe8');
        const inner = o.map((p) => add(p, scale(normalize(sub(polygonCentroid(o), p)), 0.34)));
        pen.poly(inner.map(v.p), { width: 0.18 });
      }
      s.note(roof.assumed ? 'The project shows no roof. A warm flat roof with a parapet is assumed.' : 'Warm flat roof with parapet: gravel, waterproofing, insulation, vapour barrier, deck.', 'Lay the roof to falls of at least 1:40 towards the outlets, with an overflow through the parapet.');
    }
    for (const o of roof.outlines) pen.poly(o.map(v.p), { width: 0.18, dash: [2, 1], color: GREY });
    s.use({ name: 'Outside wall below', line: { width: 0.18, dash: [2, 1], color: GREY } });
    const pts = ground ? (model.services.get(ground.floor.id)?.points ?? []) : [];
    const area1 = roof.outlines.reduce((t, o) => t + areaOf(o), 0);
    for (const p of pts.filter((x) => x.kind === 'downpipe')) {
      const at = v.xy(p.position.x, p.position.z);
      pen.circle(at, 1.2, { width: 0.18 }, '#0e8a8a');
      s.labels.block({ x: at.x - 1.5, y: at.y - 1.5, w: 3, h: 3 });
      s.label(`DP ${p.label ?? ''}`, at, { size: 2.1, near: [{ x: 0, y: 4 }, { x: 0, y: -4 }], leader: true });
      s.use({ name: 'Downpipe', symbol: [{ d: 'M-1.2 0a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0z', fill: true }], color: '#0e8a8a' });
    }
    for (const p of pts.filter((x) => x.kind === 'soilStack')) {
      const at = v.xy(p.position.x, p.position.z);
      pen.circle(at, 1.6, { width: 0.25, color: '#7a5230' }, '#ffffff');
      s.label('Vent pipe', at, { size: 2.1, near: [{ x: 0, y: 4 }], leader: true });
    }
    s.note(`Roof area on plan ${area(area1, model.project.settings.units)}. Rainwater is sized for ${model.rules.rain.intensity} mm/h.`);
  });
}
