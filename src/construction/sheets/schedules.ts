import { findMaterial } from '../../catalog/materials';
import { doorStyle, goesUp, windowStyle } from '../../geometry/openings';
import { finishOf } from '../../geometry/wallFinishes';
import type { Opening } from '../../types/model';
import type { Storey } from '../../services/house';
import { GREY, INK, PALE } from '../kit/pen';
import { area, dimText } from '../kit/plan';
import type { Sheet, SheetDef } from '../kit/sheet';
import { table, type Column } from '../kit/table';
import { drawingArea } from '../kit/paper';
import type { DrawingModel } from '../model';
import type { SetOptions } from '../options';
import { amountText, quantities } from '../quantities';

const DOOR_NAMES = { panel: 'Panelled', flush: 'Flush', glazed: 'Glazed', sliding: 'Sliding, glazed', roller: 'Roller shutter', sectional: 'Sectional overhead', barn: 'Boarded sliding' };
const WINDOW_NAMES = { casement: 'Casement', grid: 'Casement with glazing bars', picture: 'Fixed picture window' };

/** Cuts long tables over sheets. */
function pagesOf<T>(rows: T[], per: number): T[][] {
  return Array.from({ length: Math.max(1, Math.ceil(rows.length / per)) }, (_, i) => rows.slice(i * per, (i + 1) * per));
}

export function scheduleSheets(model: DrawingModel, options: SetOptions): SheetDef[] {
  const { paper } = options;
  const units = model.project.settings.units;
  const a = drawingArea(paper);
  const all = model.storeys.flatMap((st) => st.floor.openings.filter((o) => model.tags.has(o.id)).map((o) => ({ o, st })));
  const by = (kind: Opening['kind']) => all.filter((x) => x.o.kind === kind).sort((p, q) => Number(model.tags.get(p.o.id)!.slice(1)) - Number(model.tags.get(q.o.id)!.slice(1)));
  const room = (o: Opening, st: Storey) => {
    const names = st.rooms.filter((r) => r.faces.some((f) => f.wall.id === o.hostWallId && o.offset > f.from - 0.05 && o.offset < f.to + 0.05)).map((r) => r.name);
    const outer = st.outside.some((f) => f.wall.id === o.hostWallId && o.offset > f.from && o.offset < f.to);
    return [...names, ...(outer ? ['outside'] : [])].join(' / ');
  };
  const cards = [...by('door').map((x) => ({ ...x, door: true })), ...by('window').map((x) => ({ ...x, door: false })), ...by('opening').map((x) => ({ ...x, door: true }))];
  const cw = 47;
  const ch = 58;
  const cols = Math.floor(a.w / cw);
  const per = cols * Math.floor((a.h - 10) / ch);
  const openings = cards.length
    ? pagesOf(cards, per).map((list, n, pages): SheetDef => ({
        number: `A-50${n + 1}`, title: `Door and window schedule${pages.length > 1 ? ` ${n + 1}/${pages.length}` : ''}`, paper,
        draw: (s) => {
          s.pen.text('Doors and windows', { x: a.x, y: a.y + 5 }, { size: 4.5, bold: true });
          list.forEach(({ o, st, door }, i) => card(s, o, st, door, a.x + (i % cols) * cw, a.y + 10 + Math.floor(i / cols) * ch, cw, ch, room(o, st)));
          s.note(
            'Seen from the outside. Sizes are structural openings, width x height; the maker measures on site before production.',
            'Glass in doors, and windows below 800 mm from the floor, is safety glass.',
            'Outside doors and windows: insulating glass with warm edge, draught seals and locks to the insurer\'s requirements.',
            'Every bedroom needs a window or door that people can escape through.',
          );
        },
      }))
    : [];

  const name = (id: string | undefined, fallback: string) => findMaterial(model.project.materials, id)?.name ?? fallback;
  const rooms = model.storeys.flatMap((st) => st.rooms.map((r) => {
    const src = st.floor.rooms.find((x) => x.id === r.id);
    const walls = [...new Set(r.faces.map((f) => name(finishOf(f.wall, f), 'White paint')))];
    return [st.floor.name, r.name, area(r.area, units), name(src?.floorMaterialId, 'Not chosen'), walls.join(', '), name(src?.ceilingMaterialId, 'White paint'), `${dimText(st.floor.height, units)}`, r.wet ? 'Waterproof floor and splash areas; moisture-resistant board' : r.hasKitchen ? 'Washable paint at worktops' : ''];
  }));
  const finishes = pagesOf(rooms, Math.floor((a.h - 20) / 8)).map((list, n, pages): SheetDef => ({
    number: `A-52${n + 1}`, title: `Room finishes schedule${pages.length > 1 ? ` ${n + 1}/${pages.length}` : ''}`, paper,
    draw: (s) => {
      s.pen.text('Room finishes', { x: a.x, y: a.y + 5 }, { size: 4.5, bold: true });
      table(s, a.x, a.y + 10, a.w - 4, FINISH_COLUMNS, list);
      s.note('Finishes are those chosen in the project.', 'Floor tiles in wet rooms with slip resistance suited to bare feet.');
    },
  }));

  const list = quantities(model);
  // two columns of rows per sheet
  const rowH = 4.6;
  const half = Math.floor((a.h - 22) / rowH) - 2;
  const lines: { head?: string; q?: (typeof list)[0] }[] = [];
  list.forEach((q, i) => {
    if (!i || list[i - 1].group !== q.group) lines.push({ head: q.group });
    lines.push({ q });
  });
  const sheets = pagesOf(lines, half * 2).map((page, n, pages): SheetDef => ({
    number: `A-70${n + 1}`, title: `Quantities${pages.length > 1 ? ` ${n + 1}/${pages.length}` : ''}`, paper,
    draw: (s) => {
      const { pen } = s;
      pen.text('Quantities, bill of materials', { x: a.x, y: a.y + 5 }, { size: 4.5, bold: true });
      const w = (a.w - 14) / 2;
      page.forEach((l, i) => {
        const x = a.x + (i < half ? 0 : w + 10);
        const y = a.y + 13 + (i % half) * rowH;
        if (l.head) {
          pen.text(l.head, { x, y: y + 3 }, { size: 2.8, bold: true });
          pen.line({ x, y: y + 4.1 }, { x: x + w, y: y + 4.1 }, { width: 0.25 });
        } else if (l.q) {
          const text = pen.wrap(l.q.item, w - 26, 2.4)[0];
          pen.text(text, { x, y: y + 3 }, { size: 2.4 });
          pen.text(amountText(l.q), { x: x + w - 9, y: y + 3 }, { size: 2.4, align: 'right' });
          pen.text(l.q.unit, { x: x + w - 7.5, y: y + 3 }, { size: 2.4, color: GREY });
          pen.line({ x, y: y + 4.1 }, { x: x + w, y: y + 4.1 }, { width: 0.06, color: PALE });
        }
      });
      s.note('Net quantities measured from the model, without waste except where stated. Use them for a first estimate, not for ordering.', 'Reinforcement, fixings, scaffolding, site setup and garden works are not included.');
    },
  }));
  return [...openings, ...finishes, ...sheets];
}

const FINISH_COLUMNS: Column[] = [
  { head: 'Storey', w: 1.3 }, { head: 'Room', w: 1.6 }, { head: 'Area', w: 0.9, align: 'right' }, { head: 'Floor', w: 1.6 }, { head: 'Walls', w: 2.4 }, { head: 'Ceiling', w: 1.4 },
  { head: 'Height', w: 0.8, align: 'right' }, { head: 'Remarks', w: 2.4 },
];

/** Little elevation of one door or window with its sizes. */
function card(s: Sheet, o: Opening, st: Storey, door: boolean, x: number, y: number, w: number, h: number, where: string): void {
  const { pen, model } = s;
  const units = model.project.settings.units;
  pen.rect({ x: x + 1, y: y + 1, w: w - 2, h: h - 2 }, { width: 0.1, color: PALE });
  pen.text(model.tags.get(o.id)!, { x: x + 3, y: y + 6 }, { size: 3.6, bold: true });
  const k = Math.min((w - 20) / o.width, 23 / o.height);
  const [bw, bh] = [o.width * k, o.height * k];
  const bx = x + 13 + (w - 18 - bw) / 2;
  const by = y + 8 + (23 - bh);
  pen.rect({ x: bx, y: by, w: bw, h: bh }, { width: 0.3 }, door ? '#f7f5f1' : '#eaf2f7');
  const style = door ? doorStyle(o) : null;
  if (style && goesUp(style)) {
    const bands = Math.max(3, Math.round(o.height / (style === 'roller' ? 0.25 : 0.55)));
    for (let i = 1; i < bands; i++) pen.line({ x: bx, y: by + (bh * i) / bands }, { x: bx + bw, y: by + (bh * i) / bands }, { width: 0.1, color: GREY });
    pen.arrow({ x: bx + bw / 2, y: by + bh * 0.8 }, { x: bx + bw / 2, y: by + bh * 0.3 }, { width: 0.2 }, 1.2);
  } else if (o.kind !== 'opening') {
    const n = door ? (style === 'sliding' || style === 'barn' || o.width >= 1.5 ? 2 : 1) : Math.max(1, Math.round(o.width / 0.8));
    for (let i = 0; i < n; i++) {
      const p = { x: bx + (bw * i) / n + 0.8, y: by + 0.8, w: bw / n - 1.6, h: bh - (door ? 0.8 : 1.6) };
      pen.rect(p, { width: 0.13 });
      const dash = { width: 0.1, color: GREY, dash: [1, 0.7] };
      if (style === 'sliding' || style === 'barn') pen.arrow({ x: p.x + p.w * (i ? 0.75 : 0.25), y: p.y + p.h / 2 }, { x: p.x + p.w * (i ? 0.25 : 0.75), y: p.y + p.h / 2 }, { width: 0.15 }, 1.2);
      else if (door || windowStyle(o) !== 'picture') {
        // the point of the triangle is on the hinge side
        const left = door ? !!o.flipHinge === (n === 1) && n === 1 : i % 2 === 0;
        const hinge = left ? p.x : p.x + p.w;
        const free = left ? p.x + p.w : p.x;
        pen.path([{ x: free, y: p.y }, { x: hinge, y: p.y + p.h / 2 }, { x: free, y: p.y + p.h }], dash);
        if (door) pen.circle({ x: free + (left ? -1 : 1), y: p.y + p.h * 0.52 }, 0.4, null, INK);
      }
    }
  }
  pen.text(dimText(o.width, units), { x: bx + bw / 2, y: by + bh + 3 }, { size: 2, align: 'center' });
  pen.text(dimText(o.height, units), { x: bx - 1, y: by + bh / 2 }, { size: 2, align: 'center', angle: 90 });
  let ty = y + 37;
  const row = (t: string, color?: string) => (ty = pen.block(t, x + 3, ty, w - 6, { size: 2.1, color }) + 0.5);
  row(o.kind === 'opening' ? 'Opening without a door' : door ? `${DOOR_NAMES[doorStyle(o)]} door` : WINDOW_NAMES[windowStyle(o)]);
  if (!door) row(`Sill ${dimText(o.sillHeight, units)} above the floor`);
  row(`${st.floor.name}: ${where}`, GREY);
}
