import { it } from 'vitest';
import { appendFileSync, writeFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readPage, scaleContent, type PdfPage } from './pdf/pageLines';
import { readScale } from './pdf/readScale';
import { roomLabels } from './pdf/roomLabels';
import { analyse } from './analyse';
import { pdfPlan } from './testing/testPdf';
import { measure } from './testing/measure';
import { APARTMENT, FLAT, L_HOUSE } from './testing/testPlans';
import { MARGIN, onTable, photograph, rasterPlan } from './testing/damage';
const log=(...a:unknown[])=>appendFileSync('try2.log', a.join(' ')+'\n');
it('pdf', async () => {
  writeFileSync('try2.log','');
  for (const style of ['solid','hollow','hatched'] as const) for (const [ratio, format] of [[100,'a3'],[100,'a2'],[50,'a2']] as const) {
    const doc = await pdfjs.getDocument({ data: pdfPlan([FLAT, L_HOUSE, APARTMENT], style, {ratio, format}), verbosity: 0 }).promise;
    for (const [i, plan] of [FLAT, L_HOUSE, APARTMENT].entries()) {
      const c0 = await readPage((await doc.getPage(i+1)) as unknown as PdfPage, pdfjs.OPS as never);
      const s0 = readScale(c0.texts, c0.prims, { ...c0, pixelsPerPoint: 1 })!;
      const k = Math.min(3200/Math.max(c0.width,c0.height), 64*s0.metresPerPixel);
      const c = scaleContent(c0, k); const mpp = s0.metresPerPixel/k;
      const t=performance.now();
      const r = analyse({ picture: {width: Math.round(c.width), height: Math.round(c.height), data: new Uint8Array(Math.round(c.width)*Math.round(c.height)).fill(255)}, prims: c.prims, metre: 1/mpp });
      log(plan.name, style, ratio, format, Math.round(performance.now()-t)+'ms', c.width|0, c0.prims.length, JSON.stringify(s0), (1/mpp).toFixed(1), (r.guess.metre*mpp).toFixed(2), JSON.stringify(roomLabels(c.texts).map(x=>x.name)), '\n    ', JSON.stringify(measure(plan, r.plan, mpp)), r.plan.walls.length!==plan.walls.length || measure(plan,r.plan,mpp).missed.length ? '\n'+r.plan.walls.map(w=>`   ${[w.start.x,w.start.y,w.end.x,w.end.y,w.thickness+4/mpp].map(v=>(v*mpp-4).toFixed(2)).join(' ')} ${w.style} ${w.openings.map(o=>o.kind+(o.from*mpp).toFixed(2)+'-'+(o.to*mpp).toFixed(2)+' '+o.confidence.toFixed(2))}`).join('\n'):'');
    }
  }
}, 120000);
