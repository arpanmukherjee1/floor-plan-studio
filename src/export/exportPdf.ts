import { jsPDF } from 'jspdf';
import { itemDims } from '../catalog/builders';
import { findMaterial } from '../catalog/materials';
import { getCatalogItem } from '../catalog/registry';
import { openingCenter } from '../geometry/openings';
import { polygonCentroid } from '../geometry/rooms';
import { formatArea, formatLength } from '../geometry/units';
import { normalize, perp, sub } from '../geometry/vec';
import { wallAngle, wallConnections, wallLength, wallMid, wallQuad } from '../geometry/walls';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import type { Floor, MaterialDef, Project, Vec2 } from '../types/model';
import { downloadBlob, slug } from './fileio';

type Pt = { x: number; y: number };

function rgb(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  const n = parseInt(c.length === 3 ? c.replace(/(.)/g, '$1$1') : c, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rotate(lx: number, ly: number, a: number): Pt {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: lx * c - ly * s, y: lx * s + ly * c };
}

/** Export the active floor as a printable PDF sheet (vector plan + dimensions + title block). */
export function exportProjectPdf(): void {
  const ps = useProjectStore.getState();
  const project: Project = ps.toProject();
  const floor = getFloor(ps.doc, useViewStore.getState().activeFloorId) ?? project.building.floors[0];
  const units = project.settings.units;
  const materials = project.materials;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const PAGE_W = 297;
  const PAGE_H = 210;
  const M = 12;
  const TITLE_H = 24;
  const areaX = M;
  const areaY = M;
  const areaW = PAGE_W - 2 * M;
  const areaH = PAGE_H - 2 * M - TITLE_H;

  // bounds (meters)
  const pts: Vec2[] = [];
  for (const w of floor.walls) pts.push(w.start, w.end);
  for (const r of floor.rooms) pts.push(...r.boundary);
  for (const it of floor.items) pts.push({ x: it.transform.position.x, y: it.transform.position.z });
  if (pts.length === 0) pts.push({ x: -1, y: -1 }, { x: 1, y: 1 });
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minZ = Math.min(...pts.map((p) => p.y));
  const maxZ = Math.max(...pts.map((p) => p.y));
  const bw = Math.max(maxX - minX, 0.5);
  const bh = Math.max(maxZ - minZ, 0.5);
  const scale = Math.min(areaW / bw, areaH / bh) * 0.92; // mm per meter
  const ox = areaX + (areaW - bw * scale) / 2 - minX * scale;
  const oy = areaY + (areaH - bh * scale) / 2 - minZ * scale;
  const mm = (x: number, z: number): Pt => ({ x: ox + x * scale, y: oy + z * scale });

  const fillPoly = (poly: Pt[], style: string) => {
    if (poly.length < 2) return;
    const rel = poly.slice(1).map((p, i) => [p.x - poly[i].x, p.y - poly[i].y] as [number, number]);
    doc.lines(rel, poly[0].x, poly[0].y, [1, 1], style, true);
  };

  // rooms
  doc.setDrawColor(150);
  for (const r of floor.rooms) {
    if (r.boundary.length < 3) continue;
    doc.setFillColor(236, 240, 244);
    fillPoly(r.boundary.map((p) => mm(p.x, p.y)), 'F');
  }

  // walls
  const conn = wallConnections(floor.walls);
  doc.setFillColor(70, 80, 95);
  for (const w of floor.walls) {
    const q = wallQuad(w, conn.get(w.id) ?? { start: false, end: false });
    if (q.length < 8) continue;
    const poly: Pt[] = [];
    for (let i = 0; i < q.length; i += 2) poly.push(mm(q[i], q[i + 1]));
    fillPoly(poly, 'F');
  }

  // openings (white gaps + symbols)
  const wallMap = new Map(floor.walls.map((w) => [w.id, w]));
  for (const o of floor.openings) {
    const w = wallMap.get(o.hostWallId);
    if (!w) continue;
    const c = openingCenter(w, o.offset);
    const dir = normalize(sub(w.end, w.start));
    const n = perp(dir);
    const hw = o.width / 2;
    const ht = w.thickness / 2 + 0.02;
    const corner = (sa: number, sb: number) => mm(c.x + dir.x * hw * sa + n.x * ht * sb, c.y + dir.y * hw * sa + n.y * ht * sb);
    doc.setFillColor(255, 255, 255);
    fillPoly([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], 'F');
    doc.setDrawColor(180, 130, 30);
    doc.setLineWidth(0.3);
    if (o.kind === 'window') {
      const a = mm(c.x - dir.x * hw, c.y - dir.y * hw);
      const b = mm(c.x + dir.x * hw, c.y + dir.y * hw);
      doc.line(a.x, a.y, b.x, b.y);
    } else {
      const hinge = mm(c.x - dir.x * hw, c.y - dir.y * hw);
      const open = mm(c.x - dir.x * hw + n.x * o.width, c.y - dir.y * hw + n.y * o.width);
      doc.line(hinge.x, hinge.y, open.x, open.y);
    }
  }

  // items
  doc.setLineWidth(0.2);
  for (const it of floor.items) {
    const def = it.source.kind === 'catalog' ? getCatalogItem(it.source.catalogItemId) : undefined;
    const fp =
      def ? itemDims(def, it) : project.uploadedAssets.find((a) => it.source.kind === 'uploaded' && a.id === it.source.assetId)?.footprint ?? { w: 0.6, d: 0.6 };
    const color = findMaterial(materials, def?.defaultMaterials?.body ?? it.materialOverrides?.body)?.flatColor ?? '#9aa3ad';
    const cx = it.transform.position.x;
    const cz = it.transform.position.z;
    const a = it.transform.rotationY;
    const corners: Pt[] = [
      [-fp.w / 2, -fp.d / 2],
      [fp.w / 2, -fp.d / 2],
      [fp.w / 2, fp.d / 2],
      [-fp.w / 2, fp.d / 2],
    ].map(([lx, ly]) => {
      const r = rotate(lx, ly, a);
      return mm(cx + r.x, cz + r.y);
    });
    doc.setFillColor(...rgb(color));
    doc.setDrawColor(60);
    fillPoly(corners, 'FD');
  }

  // dimensions (wall lengths)
  doc.setTextColor(60);
  doc.setFontSize(7);
  for (const w of floor.walls) {
    const L = wallLength(w);
    if (L < 0.1) continue;
    const m = wallMid(w);
    const p = mm(m.x, m.y);
    doc.text(formatLength(L, units), p.x, p.y, { align: 'center', baseline: 'middle' });
  }

  // room labels
  doc.setFontSize(8);
  doc.setTextColor(40);
  for (const r of floor.rooms) {
    if (r.boundary.length < 3) continue;
    const c = polygonCentroid(r.boundary);
    const p = mm(c.x, c.y);
    doc.text(r.name, p.x, p.y - 1.5, { align: 'center', baseline: 'middle' });
    doc.setFontSize(7);
    doc.text(formatArea(r.areaSqm, units), p.x, p.y + 2.5, { align: 'center', baseline: 'middle' });
    doc.setFontSize(8);
  }

  // notes
  doc.setFillColor(245, 158, 11);
  for (const nt of floor.notes) {
    const p = mm(nt.position.x, nt.position.y);
    doc.circle(p.x, p.y, 1.4, 'F');
  }

  drawTitleBlock(doc, project, floor, scale, PAGE_W, PAGE_H, M, TITLE_H, units);

  downloadBlob(`${slug(project.name)}.pdf`, doc.output('blob'));
}

function drawTitleBlock(
  doc: jsPDF,
  project: Project,
  floor: Floor,
  scale: number,
  pageW: number,
  pageH: number,
  margin: number,
  titleH: number,
  units: Project['settings']['units'],
) {
  const y = pageH - margin - titleH;
  doc.setDrawColor(120);
  doc.setLineWidth(0.4);
  doc.rect(margin, y, pageW - 2 * margin, titleH);

  doc.setTextColor(20);
  doc.setFontSize(13);
  doc.text(project.name || 'Floor Plan', margin + 4, y + 8);
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(`${floor.name}  ·  ${new Date().toLocaleDateString()}  ·  Units: ${units}`, margin + 4, y + 15);
  const ratio = Math.max(1, Math.round(1000 / scale));
  doc.text(`Scale ≈ 1:${ratio}`, margin + 4, y + 20);

  // scale bar
  const candidates = [10, 5, 2, 1, 0.5];
  const barM = candidates.find((c) => c * scale <= 45) ?? 0.5;
  const barLen = barM * scale;
  const bx = pageW - margin - barLen - 28;
  const by = y + titleH - 7;
  doc.setDrawColor(20);
  doc.setLineWidth(0.5);
  doc.line(bx, by, bx + barLen, by);
  doc.line(bx, by - 1.5, bx, by + 1.5);
  doc.line(bx + barLen, by - 1.5, bx + barLen, by + 1.5);
  doc.setFontSize(8);
  doc.text(`${barM} m`, bx + barLen + 2, by + 1);

  // north arrow
  const nx = pageW - margin - 10;
  const ny = y + 9;
  doc.setFillColor(20, 20, 20);
  doc.triangle(nx, ny - 5, nx - 2.5, ny + 2, nx + 2.5, ny + 2, 'F');
  doc.setFontSize(8);
  doc.text('N', nx, ny + 6, { align: 'center' });
}
