import { jsPDF } from 'jspdf';
import type { Project } from '../types/model';
import { paperOf } from './kit/paper';
import { Pen, plain } from './kit/pen';
import { Sheet, type SheetDef } from './kit/sheet';
import { drawingModel, type DrawingModel } from './model';
import type { SetOptions } from './options';
import { coverSheet, elevationSheets, floorPlanSheets, roofSheet, sectionSheets, siteSheet } from './sheets/architecture';
import { detailSheets } from './sheets/details';
import { scheduleSheets } from './sheets/schedules';
import { airSheets, electricalSheets, waterSheets } from './sheets/services';
import { structureSheets } from './sheets/structure';

/** The sheets of the set in binding order. */
export function sheetList(model: DrawingModel, options: SetOptions): SheetDef[] {
  const has = (g: SetOptions['groups'][0]) => options.groups.includes(g);
  const built = model.storeys.length > 0 && !!model.house.ground;
  const list: SheetDef[] = [];
  list.push(coverSheet(model, options, () => list));
  if (has('site')) list.push(siteSheet(model, options));
  if (!built) {
    return list;
  }
  if (has('plans')) list.push(...floorPlanSheets(model, options), ...roofSheet(model, options));
  if (has('elevations')) list.push(...elevationSheets(model, options), ...sectionSheets(model, options));
  if (has('structure')) list.push(...structureSheets(model, options));
  if (has('electrical')) list.push(...electricalSheets(model, options));
  if (has('water')) list.push(...waterSheets(model, options));
  if (has('air')) list.push(...airSheets(model, options));
  if (has('schedules')) list.push(...scheduleSheets(model, options));
  if (has('details')) list.push(...detailSheets(model, options));
  // by discipline, then by number
  const rank = (d: SheetDef) => 'ASEPM'.indexOf(d.number[0]);
  list.sort((a, b) => rank(a) - rank(b) || a.number.localeCompare(b.number, 'en', { numeric: true }));
  return list;
}

export function buildDrawingSet(project: Project, options: SetOptions, onSheet?: (at: number, of: number) => void): { doc: jsPDF; sheets: SheetDef[] } {
  const model = drawingModel(project, options.revision);
  const sheets = sheetList(model, options);
  const size = (d: SheetDef): [number, number] => [paperOf(d.paper).w, paperOf(d.paper).h];
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: size(sheets[0]), compress: true });
  doc.setProperties({ title: `${plain(project.name)} - construction drawings`, creator: 'Floor Plan Studio' });
  const pen = new Pen(doc);
  sheets.forEach((d, i) => {
    if (i) doc.addPage(size(d), 'landscape');
    onSheet?.(i + 1, sheets.length);
    new Sheet(pen, model, d, { at: i + 1, of: sheets.length }).draw();
    doc.outline.add(null, `${d.number} ${plain(d.title)}`, { pageNumber: i + 1 });
  });
  return { doc, sheets };
}
