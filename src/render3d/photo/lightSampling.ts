/**
 * Makes interiors converge several times faster. The path tracer picks which light to test, and which part of the
 * sky, without knowing about walls, so indoors nearly every test of sun and sky is wasted. Here, inside the rooms:
 * - sky samples are aimed through the windows (and still, some of the time, at the bright parts of the sky);
 * - the sun is only tested from points that could see it through a window.
 * Only the odds change, and the tracer divides by them, so the picture stays correct.
 *
 * Bulbs also get a size. As points they would throw the hard shadow of every wire in a lamp on the ceiling.
 *
 * This edits the shader
 * functions of three-gpu-pathtracer 0.0.31. If the text it looks for ever changes, a warning is logged and the
 * tracer's own sampling stays.
 */
import type { WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';
import { environmentSampleStruct } from 'three-gpu-pathtracer/src/webgpu/nodes/structs.wgsl.js';
import { wgslTagFn } from 'three-mesh-bvh/webgpu';
import type { OpenSky, Portal } from './openSky';

/** Odds of testing the sun where no window lets it in. Not zero: the roof may be hidden, or a wall missing. */
const HIDDEN_SUN = 0.01;
/** Lowest share of the sky's normal odds, far from any window. */
const DIM_SKY = 0.03;
/** How many of the sky samples go through windows instead of to the bright parts of the sky. */
const THROUGH_WINDOWS = 0.8;

const BULB_RADIUS = 0.04; // m

type Arg = unknown;
interface ShaderFunction {
  tokens: readonly string[];
  args: readonly Arg[];
}
interface LightsInfo {
  getLightWeight: ShaderFunction;
  getLightsWeight: ShaderFunction;
  getEnvironmentPdf: ShaderFunction;
  selectLight: ShaderFunction;
  sampleLight: ShaderFunction;
  randomLightSample: ShaderFunction;
  envInfo: { getWeight: Arg; getDirPdf: Arg; sampleDir: Arg; sampleColor: Arg };
}

const originals = new WeakMap<object, ShaderFunction[]>();

/** Call before every `setScene`, which compiles the shaders. */
export function aimAtWindows(tracer: WebGPUPathTracer, { portals, rooms }: OpenSky): void {
  const { _lightsInfo: info, _pathTracer: kernels } = tracer as unknown as {
    _lightsInfo: LightsInfo;
    _pathTracer: { materialKernel: { _fn: { functionNode: ShaderFunction } } };
  };
  const functions = [info.getLightWeight, info.getLightsWeight, info.getEnvironmentPdf, info.selectLight, info.sampleLight, info.randomLightSample, kernels.materialKernel._fn.functionNode];
  const materialKernel = functions[6];
  const before = originals.get(tracer) ?? functions.map(({ tokens, args }) => ({ tokens, args }));
  originals.set(tracer, before);
  const restore = () => functions.forEach((f, i) => Object.assign(f, before[i]));
  restore();

  try {
    replace(info.randomLightSample, 'let lightRay = light.u - rayOrigin;', `
      let height = ruv.x * 2.0 - 1.0;
      let around = ruv.y * 6.2832;
      let bulb = light.u + ${BULB_RADIUS} * vec3f( sqrt( 1.0 - height * height ) * vec2f( cos( around ), sin( around ) ), height ).xzy;
      let lightRay = bulb - rayOrigin;`);
    replace(info.randomLightSample, 'rayOrigin, light.u, lightRay', 'rayOrigin, bulb, lightRay');
    if (!rooms.length) return;
    const { envInfo } = info;
    const sky = skyFunctions(envInfo, { portals, rooms });
    insert(info.getLightWeight, 'return power;', 'return power * ', sky.sunOdds, '( position, light.u );');
    for (const f of [info.getLightsWeight, info.getEnvironmentPdf, info.selectLight]) swap(f, envInfo.getWeight, '()', sky.weight, '( position )');
    swap(info.getEnvironmentPdf, envInfo.getDirPdf, '( direction )', sky.pdf, '( position, direction )');
    swap(info.sampleLight, envInfo.sampleDir, '( random.zw )', sky.sample, '( position, random.yzw )');
    // The odds of a sky sample now depend on where it started, so a ray through a pane must remember its start.
    replace(materialKernel, 'rayDataStorage[ index ].origin = bounceOrigin;', 'rayDataStorage[ index ].origin = select( bounceOrigin, input.origin, keepsScatterPdf );');
    replace(materialKernel, /(\.direction = scatterRec\.direction;\s*rayDataStorage\[ index \]\.rayStart = )0\.0;/, '$1select( 0.0, input.rayStart + input.hit.dist, keepsScatterPdf );');
  } catch (e) {
    restore();
    console.warn('[photo] light sampling not tuned:', e);
  }
}

function replace(f: ShaderFunction, find: string | RegExp, put: string): void {
  const tokens = f.tokens.map((t) => t.replace(find, put));
  if (tokens.join() === f.tokens.join()) throw new Error(`not found: ${find}`);
  f.tokens = tokens;
}

/** Replaces `find` by text with a function name in the middle. */
function insert(f: ShaderFunction, find: string, head: string, fn: Arg, tail: string): void {
  const i = f.tokens.findIndex((t) => t.includes(find));
  if (i < 0) throw new Error(`not found: ${find}`);
  const [a, b] = f.tokens[i].split(find);
  f.tokens = [...f.tokens.slice(0, i), a + head, tail + b, ...f.tokens.slice(i + 1)];
  f.args = [...f.args.slice(0, i), fn, ...f.args.slice(i)];
}

/** Calls `to` wherever `from` was called. */
function swap(f: ShaderFunction, from: Arg, call: string, to: Arg, newCall: string): void {
  let found = false;
  const tokens = [...f.tokens];
  f.args = f.args.map((a, i) => {
    if (a !== from || !tokens[i + 1].startsWith(call)) return a;
    found = true;
    tokens[i + 1] = newCall + tokens[i + 1].slice(call.length);
    return to;
  });
  if (!found) throw new Error(`no call ${call}`);
  f.tokens = tokens;
}

const vec = (v: readonly number[]) => `vec3f( ${v.map((n) => n.toFixed(4)).join(', ')} )`;

/** `along` runs along the wall, so the opening faces `along` turned by 90 degrees. */
const portalArgs = (p: Portal) => `${vec(p.center)}, ${vec(p.along)}, vec2f( ${(p.width / 2).toFixed(4)}, ${(p.height / 2).toFixed(4)} )`;

/** The point at `at` (-1..1 both ways) on the opening. */
const pointOn = (p: Portal) => `${vec(p.center)} + ${vec(p.along.map((v) => (v * p.width) / 2))} * at.x + vec3f( 0.0, ${(p.height / 2).toFixed(4)} * at.y, 0.0 )`;

function skyFunctions(env: LightsInfo['envInfo'], { portals, rooms }: OpenSky) {
  const each = (line: (args: string, i: number) => string) => portals.map((p, i) => line(portalArgs(p), i)).join('\n');

  const isIndoors = wgslTagFn/* wgsl */ `
    fn isIndoors( p: vec3f ) -> bool {
      return ${rooms.map(([min, max]) => `( all( p > ${vec(min)} ) && all( p < ${vec(max)} ) )`).join(' || ')};
    }
  `;
  /** Roughly the solid angle the opening covers. */
  const size = wgslTagFn/* wgsl */ `
    fn portalSize( p: vec3f, center: vec3f, along: vec3f, halfSize: vec2f ) -> f32 {
      let to = center - p;
      let area = 4.0 * halfSize.x * halfSize.y;
      let d = max( dot( to, to ), area );
      return area * abs( dot( to, vec3f( - along.z, 0.0, along.x ) ) ) / ( d * sqrt( d ) );
    }
  `;
  /** Odds per solid angle of a point picked evenly on the opening; 0 when the direction misses it. */
  const hit = wgslTagFn/* wgsl */ `
    fn portalPdf( p: vec3f, dir: vec3f, center: vec3f, along: vec3f, halfSize: vec2f ) -> f32 {
      let normal = vec3f( - along.z, 0.0, along.x );
      let facing = dot( normal, dir );
      if ( abs( facing ) < 1e-5 ) { return 0.0; }
      let t = dot( normal, center - p ) / facing;
      let at = p + dir * t - center;
      let inside = t > 0.0 && abs( dot( at, along ) ) <= halfSize.x && abs( at.y ) <= halfSize.y;
      return select( 0.0, t * t / ( 4.0 * halfSize.x * halfSize.y * abs( facing ) ), inside );
    }
  `;
  const total = wgslTagFn/* wgsl */ `
    fn portalsSize( p: vec3f ) -> f32 {
      var sum = 0.0;
      ${[size]}
      ${each((a) => `sum += portalSize( p, ${a} );`)}
      return sum;
    }
  `;
  const sunOdds = wgslTagFn/* wgsl */ `
    fn sunOdds( p: vec3f, dir: vec3f ) -> f32 {
      if ( ! ${isIndoors}( p ) ) { return 1.0; }
      var seen = 0.0;
      ${[hit]}
      ${each((a) => `seen += portalPdf( p, dir, ${a} );`)}
      return select( ${String(HIDDEN_SUN)}, 1.0, seen > 0.0 );
    }
  `;
  const weight = wgslTagFn/* wgsl */ `
    fn skyWeight( p: vec3f ) -> f32 {
      let open = ${env.getWeight}();
      if ( ! ${isIndoors}( p ) ) { return open; }
      return open * clamp( ${total}( p ) / 3.1416, ${String(DIM_SKY)}, 1.0 );
    }
  `;
  const pdf = wgslTagFn/* wgsl */ `
    fn skyPdf( p: vec3f, dir: vec3f ) -> f32 {
      let open = ${env.getDirPdf}( dir );
      if ( ! ${isIndoors}( p ) ) { return open; }
      let size = ${total}( p );
      if ( size <= 0.0 ) { return open; }
      var through = 0.0;
      ${[size, hit]}
      ${each((a) => `through += portalSize( p, ${a} ) * portalPdf( p, dir, ${a} );`)}
      return mix( open, through / size, ${String(THROUGH_WINDOWS)} );
    }
  `;
  const sample = wgslTagFn/* wgsl */ `
    fn skySample( p: vec3f, r: vec3f ) -> ${environmentSampleStruct} {
      if ( ! ${isIndoors}( p ) ) { return ${env.sampleDir}( r.yz ); }
      let size = ${total}( p );
      if ( size <= 0.0 || r.x >= ${String(THROUGH_WINDOWS)} ) {
        var s = ${env.sampleDir}( r.yz );
        s.pdf = ${pdf}( p, s.direction );
        return s;
      }
      let at = ( r.yz * 2.0 - 1.0 );
      var left = r.x / ${String(THROUGH_WINDOWS)} * size;
      var aim = p;
      ${[size]}
      ${each((a, i) => `if ( left >= 0.0 ) { aim = ${pointOn(portals[i])}; left -= portalSize( p, ${a} ); }`)}
      var s: ${environmentSampleStruct};
      s.direction = normalize( aim - p );
      s.color = ${env.sampleColor}( s.direction ).rgb;
      s.pdf = ${pdf}( p, s.direction );
      return s;
    }
  `;
  return { sunOdds, weight, pdf, sample };
}
