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
const log=(...a:unknown[])=>appendFileSync('try3.log', a.join(' ')+'\n');
it('table', async () => {
  writeFileSync('try3.log','');
  for (const plan of [FLAT, L_HOUSE, APARTMENT]) for (const style of ['solid','hollow'] as const) {
    const flat = rasterPlan(plan, style, 90, 2.5);
    const a = flat.height/flat.width;
    const ph = photograph(onTable(flat, 1700, 1400, [180,150, 1520,100, 1600,100+1420*a, 90,170+1500*a*0.95]), {degrees:0});
    const r = analyse({picture: ph});
    // true scale: page is (w+2*MARGIN) wide
    const mpp = flat.width/90/r.picture.width;
    log('TABLE', plan.name, style, r.picture.width, r.picture.height, (r.guess.metre*mpp).toFixed(2), (r.plan.angle*57.3).toFixed(2), JSON.stringify(measure(plan, r.plan, mpp)), MARGIN, '\n'+r.plan.walls.map(w=>`   ${[w.start.x,w.start.y,w.end.x,w.end.y,w.thickness].map(v=>(v*mpp-2).toFixed(2)).join(' ')} ${w.style} ${w.openings.map(o=>o.kind+(o.from*mpp).toFixed(2)+'-'+(o.to*mpp).toFixed(2))}`).join('\n'));
  }
}, 120000);
