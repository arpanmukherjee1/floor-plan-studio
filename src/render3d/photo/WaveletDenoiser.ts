/**
 * Removes the last grain from a finished path-traced image, on the GPU and without any downloads.
 *
 * Edge-avoiding wavelet filter (Dammertz et al.): blurs the lighting only, over growing distances, and stops at
 * changes of surface colour, direction or strong brightness. Textures survive because the surface colour
 * is divided out before and multiplied back after. Implements what WebGPUPathTracer.setDenoiser expects.
 */
import { EventDispatcher, ExternalTexture, StorageTexture, type StorageArrayTexture, type Texture, type WebGPURenderer } from 'three/webgpu';
import { UnpackAuxKernel } from 'three-gpu-pathtracer/src/webgpu/compute/UnpackAuxKernel.js';
import { createAuxImageTarget } from 'three-gpu-pathtracer/src/webgpu/compute/targets.js';

const PASSES = 5;
// WebGPU usage flags (GPUTextureUsage / GPUBufferUsage have no TypeScript declarations here)
const TEXTURE_BINDING = 0x04;
const STORAGE_BINDING = 0x08;
const UNIFORM = 0x40;

const SHADER = /* wgsl */ `
struct Params { step: i32, first: u32, last: u32, sigma: f32 };
@group(0) @binding(0) var color: texture_2d<f32>;
@group(0) @binding(1) var albedo: texture_2d<f32>;
@group(0) @binding(2) var normal: texture_2d<f32>;
@group(0) @binding(3) var result: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<uniform> params: Params;

const KERNEL = array<f32, 3>(0.375, 0.25, 0.0625);

fn surface(p: vec2i) -> vec3f { return max(textureLoad(albedo, p, 0).rgb, vec3f(0.02)); }
fn light(p: vec2i) -> vec3f {
  let c = textureLoad(color, p, 0).rgb;
  return select(c, c / surface(p), params.first == 1u);
}
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(result));
  let p = vec2i(id.xy);
  if (any(p >= size)) { return; }
  let a0 = textureLoad(albedo, p, 0).rgb;
  let n0 = textureLoad(normal, p, 0).rgb;
  let c0 = light(p);

  // The noise level around this pixel sets how large a difference still counts as grain.
  var mean = 0.0;
  var square = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let l = lum(light(clamp(p + vec2i(x, y), vec2i(0), size - 1)));
    mean += l / 9.0;
    square += l * l / 9.0;
  } }
  let noise = sqrt(max(square - mean * mean, 0.0));
  let reach = params.sigma * noise + 0.01 * mean + 1e-4;
  // A lone bright pixel (firefly) is judged by its neighbours, not by itself.
  let l0 = min(lum(c0), mean + 1.5 * noise);

  var sum = vec3f(0.0);
  var total = 0.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let q = p + vec2i(x, y) * params.step;
    if (any(q < vec2i(0)) || any(q >= size)) { continue; }
    let c = light(q);
    let da = textureLoad(albedo, q, 0).rgb - a0;
    let dn = textureLoad(normal, q, 0).rgb - n0;
    var same = exp(-dot(da, da) * 60.0) * exp(-dot(dn, dn) * 90.0);
    // Pixels on an outline match nobody: let them borrow a little from their direct neighbours.
    if (params.first == 1u && abs(x) + abs(y) == 1) { same = max(same, 0.06); }
    let w = KERNEL[abs(x)] * KERNEL[abs(y)] * same * exp(-abs(lum(c) - l0) / reach);
    sum += c * w;
    total += w;
  } }
  var out = select(c0, sum / total, total > 1e-5);
  if (params.last == 1u) { out *= surface(p); }
  textureStore(result, p, vec4f(out, 1.0));
}
`;

export class WaveletDenoiser extends EventDispatcher<{ progress: { progress: number } }> {
  readonly useAuxiliaryBuffers = true;
  texture: ExternalTexture | null = null;
  complete = false;
  running = false;
  private renderer: WebGPURenderer | null = null;
  private unpack = new UnpackAuxKernel().setWorkgroupSize(8, 8, 1);
  private albedo: StorageTexture = createAuxImageTarget('photo albedo');
  private normal: StorageTexture = createAuxImageTarget('photo normal');
  private pipeline: GPUComputePipeline | null = null;
  private targets: GPUTexture[] = [];

  init(renderer: WebGPURenderer): void {
    this.renderer = renderer;
  }

  /** Called by the tracer once the last sample is in. */
  update(color: Texture, aux: StorageArrayTexture | null = null): Texture | null {
    if (this.complete || !aux) return this.texture;
    this.run(color, aux);
    this.complete = true;
    this.dispatchEvent({ type: 'progress', progress: 1 });
    return this.texture;
  }

  /** Cleans the picture as it is now. Also used for previews while samples still come in. */
  run(color: Texture, aux: StorageArrayTexture): void {
    const renderer = this.renderer;
    if (!renderer) return;
    this.reset();
    const { width, height } = aux.image as { width: number; height: number };
    this.albedo.setSize(width, height, 1);
    this.normal.setSize(width, height, 1);
    Object.assign(this.unpack, { auxTarget: aux, albedoTarget: this.albedo, normalTarget: this.normal });
    renderer.compute(this.unpack.kernel, this.unpack.getDispatchSize(width, height));
    renderer.initTexture(color);

    const backend = renderer.backend as unknown as { device: GPUDevice; get: (t: Texture) => { texture: GPUTexture } };
    const { device } = backend;
    this.pipeline ??= device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: SHADER }), entryPoint: 'main' },
    });
    this.targets = [0, 1].map(() =>
      device.createTexture({
        size: [width, height],
        format: 'rgba16float',
        usage: TEXTURE_BINDING | STORAGE_BINDING,
      }),
    );
    const guides = [this.albedo, this.normal].map((t) => backend.get(t).texture.createView());
    let input = backend.get(color).texture;
    for (let i = 0; i < PASSES; i++) {
      const output = this.targets[i % 2];
      const params = device.createBuffer({ size: 16, usage: UNIFORM, mappedAtCreation: true });
      const view = new DataView(params.getMappedRange());
      view.setInt32(0, 2 ** i, true);
      view.setUint32(4, i === 0 ? 1 : 0, true);
      view.setUint32(8, i === PASSES - 1 ? 1 : 0, true);
      view.setFloat32(12, 3, true);
      params.unmap();
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup({
          layout: this.pipeline.getBindGroupLayout(0),
          entries: [input.createView(), ...guides, output.createView(), { buffer: params }].map((resource, binding) => ({ binding, resource })),
        }),
      );
      pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
      pass.end();
      device.queue.submit([encoder.finish()]);
      input = output;
    }
    this.texture = new ExternalTexture(input);
    Object.assign(this.texture, { image: { width, height } }); // three can't know the size otherwise
  }

  reset(): void {
    this.texture?.dispose();
    this.texture = null;
    this.targets.forEach((t) => t.destroy());
    this.targets = [];
    this.complete = false;
  }

  dispose(): void {
    this.reset();
    this.unpack.dispose();
    this.albedo.dispose();
    this.normal.dispose();
  }
}
