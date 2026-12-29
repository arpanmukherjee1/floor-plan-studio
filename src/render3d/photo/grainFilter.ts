/**
 * Removes the grain from a path-traced image, on the GPU and without any downloads. Raw WebGPU, no three.js.
 *
 * Edge-avoiding wavelet filter guided by measured noise (after Dammertz et al. and SVGF). It blurs the lighting only,
 * over growing distances. Textures survive because the surface colour is divided out before and multiplied back after.
 * How much a pixel may differ from its neighbour before it counts as detail comes from comparing the picture with a
 * copy taken around half time: grain changes between the two, shadows and reflections stay.
 *
 * Pixels half covered by sky are left alone (alpha -1): their light belongs to neither side, and blurred with others
 * it draws a white fringe around leaves. They hardly have grain.
 *
 * Steps: `prepare` (lighting and its noise), `settle` (even out the noise estimate, tame stray bright pixels),
 * `blur` several times, `outline` (pixels mixing two surfaces keep to the light of both).
 */

/** What the tracer accumulates, straight from its storage textures. */
export interface Accumulated {
  /** One channel per layer, r32float. */
  color: GPUTexture;
  /** Samples per pixel, r32uint, rows in the opposite order. */
  counts: GPUTexture;
}

const BLURS = 6;
// WebGPU usage flags (GPUTextureUsage / GPUBufferUsage have no TypeScript declarations here)
const COPY_TO_BUFFER = 0x08;
const TEXTURE_BINDING = 0x04;
const STORAGE_BINDING = 0x08;
const UNIFORM = 0x40;

const COMMON = /* wgsl */ `
@group(0) @binding(0) var aux: texture_2d_array<u32>;
@group(0) @binding(1) var result: texture_storage_2d<rgba16float, write>;

// Packed by the tracer: albedo.rg | albedo.b, normal.z | normal.xy, normals squeezed into 0..1
struct Surface { albedo: vec3f, normal: vec3f };
fn surfaceAt(p: vec2i) -> Surface {
  let a = unpack2x16float(textureLoad(aux, p, 0, 0).r);
  let b = unpack2x16float(textureLoad(aux, p, 1, 0).r);
  let c = unpack2x16float(textureLoad(aux, p, 2, 0).r);
  return Surface(vec3f(a, b.x), vec3f(c, b.y) * 2.0 - 1.0);
}
// The small floor keeps reflections on black surfaces from exploding.
fn tint(s: Surface) -> vec3f { return s.albedo + 0.03; }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn read(t: texture_2d_array<f32>, p: vec2i) -> vec3f {
  return vec3f(textureLoad(t, p, 0, 0).r, textureLoad(t, p, 1, 0).r, textureLoad(t, p, 2, 0).r);
}
/** The sky has no surface: its normal is zero. */
fn open(s: Surface) -> bool { return dot(s.normal, s.normal) < 1e-3; }
/** 1 for points of one surface, 0 across an edge. */
fn alike(a: Surface, b: Surface) -> f32 {
  let da = a.albedo - b.albedo;
  let dn = a.normal - b.normal;
  return exp(-dot(da, da) * 40.0 - dot(dn, dn) * 22.0);
}
`;

const PREPARE = /* wgsl */ `
${COMMON}
@group(0) @binding(2) var color: texture_2d_array<f32>;
@group(0) @binding(3) var counts: texture_2d<u32>;
@group(0) @binding(4) var halfColor: texture_2d_array<f32>;
@group(0) @binding(5) var halfCounts: texture_2d<u32>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(result));
  let p = vec2i(id.xy);
  if (any(p >= size)) { return; }
  let below = vec2i(p.x, size.y - 1 - p.y);
  let n = f32(textureLoad(counts, below, 0).r & 0x3fffffffu);
  let h = f32(textureLoad(halfCounts, below, 0).r & 0x3fffffffu);
  let by = tint(surfaceAt(p));
  let light = read(color, p) / by;
  // The two halves of the samples are independent, so their difference is the noise.
  var noise = 1.0 * lum(light);
  if (h > 0.0 && n > h) { noise = abs(lum(read(halfColor, p) / by) - lum(light)) * sqrt(h / (n - h)); }
  noise = min(noise, 60000.0);
  if (!open(surfaceAt(p))) {
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      if (open(surfaceAt(clamp(p + vec2i(x, y), vec2i(0), size - 1)))) { noise = -1.0; }
    } }
  }
  textureStore(result, p, vec4f(min(light, vec3f(60000.0)), noise));
}
`;

const SETTLE = /* wgsl */ `
${COMMON}
@group(0) @binding(2) var input: texture_2d<f32>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(result));
  let p = vec2i(id.xy);
  if (any(p >= size)) { return; }
  let s0 = surfaceAt(p);
  let c0 = textureLoad(input, p, 0);
  if (c0.a < 0.0) { textureStore(result, p, c0); return; }
  var noise = 0.0;
  var total = 0.0;
  var mean = 0.0;
  var square = 0.0;
  var others = 0.0;
  for (var y = -3; y <= 3; y++) { for (var x = -3; x <= 3; x++) {
    let q = p + vec2i(x, y);
    if (any(q < vec2i(0)) || any(q >= size)) { continue; }
    let c = textureLoad(input, q, 0);
    if (c.a < 0.0) { continue; }
    let w = alike(s0, surfaceAt(q));
    noise += w * c.a * c.a;
    total += w;
    if (x == 0 && y == 0) { continue; }
    let l = lum(c.rgb);
    mean += w * l;
    square += w * l * l;
    others += w;
  } }
  noise = sqrt(noise / total);
  var light = c0.rgb;
  if (others > 2.0) {
    mean /= others;
    let spread = sqrt(max(square / others - mean * mean, 0.0));
    let l = lum(light);
    let most = mean + 2.5 * spread;
    // A lone bright pixel that was not there at half time is a stray path, not a highlight.
    if (l > most && c0.a > 0.15 * l) { light *= most / l; }
  }
  textureStore(result, p, vec4f(light, noise));
}
`;

const BLUR = /* wgsl */ `
${COMMON}
@group(0) @binding(2) var input: texture_2d<f32>;
@group(0) @binding(3) var<uniform> stride: vec4i;

const KERNEL = array<f32, 3>(0.375, 0.25, 0.0625);

/** Brightness and noise around a pixel, so single grains don't decide what is an edge. */
fn around(p: vec2i, size: vec2i) -> vec2f {
  var sum = vec2f(0.0);
  var total = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = textureLoad(input, clamp(p + vec2i(x, y), vec2i(0), size - 1), 0);
    if (c.a < 0.0) { continue; }
    let w = f32((2 - abs(x)) * (2 - abs(y)));
    sum += w * vec2f(lum(c.rgb), c.a * c.a);
    total += w;
  } }
  return sum / total;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(result));
  let p = vec2i(id.xy);
  if (any(p >= size)) { return; }
  let s0 = surfaceAt(p);
  let c0 = textureLoad(input, p, 0);
  if (c0.a < 0.0) { textureStore(result, p, c0); return; }
  let near = around(p, size);
  let noise = sqrt(near.y);
  // A pixel that stands out by more than the noise is judged by its neighbours, not by itself.
  let l0 = clamp(lum(c0.rgb), near.x - 1.5 * noise, near.x + 1.5 * noise);
  let reach = 4.0 * noise + 0.004 * l0 + 1e-4;
  // The pixel itself always counts a little: one unlike everything around it would divide by zero.
  var sum = vec4f(c0.rgb, c0.a * c0.a * 1e-3) * 1e-3;
  var total = 1e-3;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let q = p + vec2i(x, y) * stride.x;
    if (any(q < vec2i(0)) || any(q >= size)) { continue; }
    let c = textureLoad(input, q, 0);
    if (c.a < 0.0) { continue; }
    let w = KERNEL[abs(x)] * KERNEL[abs(y)] * alike(s0, surfaceAt(q)) * exp(-abs(lum(c.rgb) - l0) / reach);
    sum += vec4f(c.rgb * w, c.a * c.a * w * w);
    total += w;
  } }
  // Neighbouring pixels share samples after the first round, so the noise falls more slowly than for separate ones.
  textureStore(result, p, vec4f(sum.rgb / total, max(sqrt(sum.a) / total, 0.5 * c0.a)));
}
`;

const OUTLINE = /* wgsl */ `
${COMMON}
@group(0) @binding(2) var input: texture_2d<f32>;
@group(0) @binding(3) var color: texture_2d_array<f32>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(result));
  let p = vec2i(id.xy);
  if (any(p >= size)) { return; }
  let s0 = surfaceAt(p);
  let c0 = textureLoad(input, p, 0);
  if (c0.a < 0.0) { textureStore(result, p, vec4f(c0.rgb * tint(s0), 1.0)); return; }
  // Along an outline only few pixels are alike, so grain survives there. Their light lies between that of the
  // surfaces on either side, two pixels away.
  var support = 0.0;
  var low = vec3f(1e9);
  var high = vec3f(0.0);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    if (x == 0 && y == 0) { continue; }
    let q = clamp(p + vec2i(x, y), vec2i(0), size - 1);
    if (max(abs(x), abs(y)) == 1) { support += alike(s0, surfaceAt(q)); continue; }
    let beyond = clamp(q + vec2i(x, y) / 2, vec2i(0), size - 1);
    if (alike(surfaceAt(q), surfaceAt(beyond)) < 0.8) { continue; } // on an outline itself
    let c = textureLoad(input, q, 0).rgb;
    low = min(low, c);
    high = max(high, c);
  } }
  let mixed = select(c0.rgb, clamp(c0.rgb, low, high), high.r > 0.0);
  let light = mix(mixed, c0.rgb, smoothstep(1.0, 3.5, support));
  // Grain goes both ways, so the clean colour lies within that of the grainy pixels around. Anything else has leaked in
  // from elsewhere, like sky through gaps between leaves.
  var darkest = vec3f(1e9);
  var brightest = vec3f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = read(color, clamp(p + vec2i(x, y), vec2i(0), size - 1));
    darkest = min(darkest, c);
    brightest = max(brightest, c);
  } }
  textureStore(result, p, vec4f(clamp(light * tint(s0), darkest, brightest), 1.0));
}
`;

export class GrainFilter {
  private pipelines: Record<'prepare' | 'settle' | 'blur' | 'outline', GPUComputePipeline>;
  private targets: GPUTexture[] = [];

  constructor(private device: GPUDevice) {
    const pipeline = (code: string) =>
      device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
    this.pipelines = { prepare: pipeline(PREPARE), settle: pipeline(SETTLE), blur: pipeline(BLUR), outline: pipeline(OUTLINE) };
  }

  /** `half` is an earlier copy of `now`. The returned texture is valid until the next call. */
  run(now: Accumulated, half: Accumulated, aux: GPUTexture): GPUTexture {
    const { device } = this;
    const { width, height } = now.color;
    if (this.targets[0]?.width !== width || this.targets[0].height !== height) {
      this.release();
      this.targets = [0, 1].map(() =>
        device.createTexture({ size: [width, height], format: 'rgba16float', usage: TEXTURE_BINDING | STORAGE_BINDING }),
      );
    }
    const encoder = device.createCommandEncoder();
    let latest = 0;
    const pass = (pipeline: GPUComputePipeline, inputs: (GPUTexture | GPUBuffer)[]) => {
      latest = 1 - latest;
      const layers = aux.createView({ dimension: '2d-array' });
      const resources = [layers, this.targets[latest].createView(), ...inputs.map((r) => ('createView' in r ? r.createView() : { buffer: r }))];
      const p = encoder.beginComputePass();
      p.setPipeline(pipeline);
      p.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: resources.map((resource, binding) => ({ binding, resource })) }));
      p.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
      p.end();
    };
    pass(this.pipelines.prepare, [now.color, now.counts, half.color, half.counts]);
    pass(this.pipelines.settle, [this.targets[latest]]);
    for (let i = 0; i < BLURS; i++) {
      const stride = device.createBuffer({ size: 16, usage: UNIFORM | COPY_TO_BUFFER });
      device.queue.writeBuffer(stride, 0, new Int32Array([2 ** i, 0, 0, 0]));
      pass(this.pipelines.blur, [this.targets[latest], stride]);
    }
    pass(this.pipelines.outline, [this.targets[latest], now.color]);
    device.queue.submit([encoder.finish()]);
    return this.targets[latest];
  }

  release(): void {
    this.targets.forEach((t) => t.destroy());
    this.targets = [];
  }
}
