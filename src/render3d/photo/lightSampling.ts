/**
 * Makes interiors converge several times faster. The path tracer picks which light to test in proportion to its
 * strength, without knowing that walls block the sun and sky almost everywhere indoors, so nearly every test is
 * wasted there. Here their chance of being picked is lowered inside the building.
 *
 * Only the odds change, and the tracer divides by them, so the picture stays correct. This edits the tracer's
 * shader text (three-gpu-pathtracer 0.0.31); if the text ever changes the edit is skipped and only speed suffers.
 */
import type { Box3 } from 'three';
import type { WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';

const SUN_ODDS = 0.05;
const SKY_ODDS = 0.25;

interface ShaderFunction {
  tokens?: readonly string[];
}

export function favourIndoorLights(tracer: WebGPUPathTracer, building: Box3): void {
  const info = (tracer as unknown as { _lightsInfo?: Record<string, ShaderFunction> })._lightsInfo;
  if (!info || building.isEmpty()) return;
  const v = (p: { x: number; y: number; z: number }) => `vec3f( ${p.x.toFixed(3)}, ${p.y.toFixed(3)}, ${p.z.toFixed(3)} )`;
  const odds = (indoors: number) => `select( 1.0, ${indoors}, all( position > ${v(building.min)} ) && all( position < ${v(building.max)} ) )`;

  const edit = (name: string, change: (text: string, i: number, all: readonly string[]) => string) => {
    const node = info[name];
    if (!node?.tokens) return console.warn(`[photo] light sampling not tuned: ${name}`);
    const tokens = node.tokens.map(change);
    if (tokens.join() === node.tokens.join()) console.warn(`[photo] light sampling not tuned: ${name}`);
    node.tokens = tokens;
  };
  edit('getLightWeight', (t) => t.replace(/return power;/, `return power * ${odds(SUN_ODDS)};`));
  // `let envWeight = <call>();` in three functions that must agree
  const sky = (t: string, i: number, all: readonly string[]) =>
    i > 0 && /(total|envWeight) = $/.test(all[i - 1]) && t.startsWith('();') ? `() * ${odds(SKY_ODDS)};${t.slice(3)}` : t;
  edit('getLightsWeight', sky);
  edit('getEnvironmentPdf', sky);
  edit('selectLight', sky);
}
