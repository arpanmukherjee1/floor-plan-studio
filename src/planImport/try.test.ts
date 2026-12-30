import { it } from 'vitest';
import { findInk } from './detect/ink';
import { skewAngle, turn } from './detect/straighten';
import { findPlan } from './detect/findPlan';
import { photograph, rasterPlan } from './testing/damage';
import { measure } from './testing/measure';
import { APARTMENT, FLAT, L_HOUSE } from './testing/testPlans';
import { appendFileSync, writeFileSync } from 'node:fs';
const log=(...a:unknown[])=>appendFileSync('try.log', a.join(' ')+'\n');
writeFileSync('try.log','');
it('x', () => {
  for (const plan of [FLAT, L_HOUSE, APARTMENT]) for (const style of ['solid','hollow','hatched','grey'] as const) for (const ppm of [40,60, 90]) {
    const t=performance.now(); const r = findPlan(findInk(rasterPlan(plan, style, ppm, ppm>50?2:1.3)));
    log(plan.name, style, ppm, Math.round(performance.now()-t)+'ms', (r.guess.metre/ppm).toFixed(2), JSON.stringify(measure(plan, r.plan, 1/ppm)), r.plan.walls.length!==plan.walls.length ? '\n'+r.plan.walls.map(w=>`   ${[w.start.x,w.start.y,w.end.x,w.end.y,w.thickness].map(v=>(v/ppm-2).toFixed(2)).join(' ')} ${w.style} ${w.openings.map(o=>o.kind+(o.from/ppm).toFixed(2)+'-'+(o.to/ppm).toFixed(2))}`).join('\n'):'');
  }
  for (const plan of [FLAT, L_HOUSE, APARTMENT]) for (const style of ['solid','hollow'] as const) for (const deg of [3,-7]) {
    const ph = photograph(rasterPlan(plan, style, 90, 2.5), {degrees:deg}); const ink = findInk(ph); const a = skewAngle(ink);
    const r = findPlan(findInk(turn(ph, a, 240)));
    log('PHOTO',plan.name, style, deg, (a*57.3).toFixed(2), (r.guess.metre/90).toFixed(2), JSON.stringify(measure(plan, r.plan, 1/90)), r.plan.walls.length!==plan.walls.length ? '\n'+r.plan.walls.map(w=>`   ${[w.start.x,w.start.y,w.end.x,w.end.y,w.thickness].map(v=>(v/90-2).toFixed(2)).join(' ')} ${w.style} ${w.openings.map(o=>o.kind+(o.from/90).toFixed(2)+'-'+(o.to/90).toFixed(2))}`).join('\n'):'');
  }
}, 120000);
