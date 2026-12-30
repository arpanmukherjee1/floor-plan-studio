import { jsPDF } from 'jspdf';
import { drawTestPlan, type DrawStyle, type TestPlan } from './testPlans';

/** A test plan as a vector PDF at a true scale, one plan per page. */
export function pdfPlan(plans: TestPlan[], style: DrawStyle, { ratio = 100, format = 'a3', label = true, dimensions = true } = {}): Uint8Array {
  const pdf = new jsPDF({ unit: 'mm', format, orientation: 'landscape' });
  const k = 1000 / ratio;
  plans.forEach((plan, i) => {
    if (i) pdf.addPage(format, 'landscape');
    const { prims, texts } = drawTestPlan(plan, style, { k, x: 4 * k, y: 4 * k, line: 0.18 });
    for (const p of prims) {
      const rings = p.kind === 'fill' ? p.rings : [p.points];
      if (p.kind === 'fill') pdf.setFillColor(p.grey, p.grey, p.grey);
      else {
        pdf.setLineWidth(p.width);
        pdf.setDrawColor(p.grey);
      }
      for (const r of rings) {
        const steps = Array.from({ length: r.length / 2 - 1 }, (_, j): [number, number] => [r[j * 2 + 2] - r[j * 2], r[j * 2 + 3] - r[j * 2 + 1]]);
        pdf.lines(steps, r[0], r[1], [1, 1], p.kind === 'fill' ? 'F' : 'S', p.kind === 'fill' || p.closed);
      }
    }
    for (const t of texts) {
      if (!dimensions && /^\d/.test(t.text)) continue;
      pdf.setFontSize((t.height / 25.4) * 72);
      const w = pdf.getTextWidth(t.text) / 2;
      const [c, s] = [Math.cos(t.angle), Math.sin(t.angle)];
      const up = t.height * 0.35;
      pdf.text(t.text, t.at.x - c * w - s * up, t.at.y - s * w + c * up, { angle: (-t.angle * 180) / Math.PI });
    }
    if (label) {
      pdf.setFontSize(9);
      pdf.text(`Scale 1:${ratio}`, 10, pdf.internal.pageSize.getHeight() - 8);
    }
  });
  return new Uint8Array(pdf.output('arraybuffer'));
}
