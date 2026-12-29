/** Connects the grain filter to the path tracer: feeds it, keeps the half-time copy it needs, shows its result. */
import { EventDispatcher, ExternalTexture, type StorageArrayTexture, type StorageTexture, type Texture, type WebGPURenderer } from 'three/webgpu';
import type { WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';
import { checkpoint } from './checkpoint';
import { GrainFilter, type Accumulated } from './grainFilter';

const COPY_SRC = 0x01; // lets tests read it back
const COPY_DST = 0x02;
const TEXTURE_BINDING = 0x04;

/** Has the shape WebGPUPathTracer.setDenoiser expects. */
export class PhotoDenoiser extends EventDispatcher<{ progress: { progress: number } }> {
  readonly useAuxiliaryBuffers = true;
  texture: ExternalTexture | null = null;
  complete = false;
  running = false;
  private filter: GrainFilter | null = null;
  private half: { at: number; images: Accumulated } | null = null;
  private keepHalf = false;

  constructor(
    private renderer: WebGPURenderer,
    private tracer: WebGPUPathTracer,
  ) {
    super();
  }

  init(): void {}

  /** Called by the tracer once the last sample is in. */
  update(): Texture | null {
    if (!this.complete) {
      this.run();
      this.complete = true;
      this.dispatchEvent({ type: 'progress', progress: 1 });
    }
    return this.texture;
  }

  /** Call as samples come in. Shows a cleaned preview each time their number has doubled, then takes the copy. */
  follow(samples: number, goal: number): void {
    const at = checkpoint(samples, goal);
    if (at <= (this.half?.at ?? 0) || samples >= goal) return;
    this.run();
    this.copy(at);
  }

  /** Cleans the picture as it is now. */
  run(): void {
    const t = this.targets();
    if (!t?.aux || !this.half || this.half.images.color.width !== t.now.color.width || this.half.images.color.height !== t.now.color.height) return;
    this.filter ??= new GrainFilter(this.device);
    this.texture?.dispose();
    this.texture = new ExternalTexture(this.filter.run(t.now, this.half.images, t.aux));
    Object.assign(this.texture, { image: { width: t.now.color.width, height: t.now.color.height } }); // three can't know the size otherwise
  }

  /** Asking for more or fewer samples does not start the picture over, so the copy stays good. */
  setGoal(samples: number): void {
    this.keepHalf = true;
    this.tracer.maxSamples = samples;
    this.keepHalf = false;
  }

  /** Called by the tracer when the picture starts over or its goal changes. */
  reset(): void {
    this.texture?.dispose();
    this.texture = null;
    this.complete = false;
    if (this.keepHalf) return;
    this.half?.images.color.destroy();
    this.half?.images.counts.destroy();
    this.half = null;
  }

  dispose(): void {
    this.reset();
    this.filter?.release();
  }

  private get device(): GPUDevice {
    return (this.renderer.backend as unknown as { device: GPUDevice }).device;
  }

  private targets(): { now: Accumulated; aux: GPUTexture | null } | null {
    const t = (this.tracer as unknown as { _pathTracer: { outputTarget: Texture; sampleCountTarget: StorageTexture; auxTarget: StorageArrayTexture | null; lowResMode: boolean } })._pathTracer;
    if (t.lowResMode) return null;
    const backend = this.renderer.backend as unknown as { get: (t: Texture) => { texture?: GPUTexture } };
    const [color, counts] = [t.outputTarget, t.sampleCountTarget].map((x) => backend.get(x).texture);
    if (!color || !counts) return null;
    return { now: { color, counts }, aux: (t.auxTarget && backend.get(t.auxTarget).texture) ?? null };
  }

  private copy(at: number): void {
    const now = this.targets()?.now;
    if (!now) return;
    const { device } = this;
    const { width, height } = now.color;
    let images = this.half?.images;
    if (images?.color.width !== width || images.color.height !== height) {
      images?.color.destroy();
      images?.counts.destroy();
      const like = (t: GPUTexture) =>
        device.createTexture({ size: [width, height, t.depthOrArrayLayers], format: t.format, usage: COPY_SRC | COPY_DST | TEXTURE_BINDING });
      images = { color: like(now.color), counts: like(now.counts) };
    }
    const encoder = device.createCommandEncoder();
    for (const k of ['color', 'counts'] as const) encoder.copyTextureToTexture({ texture: now[k] }, { texture: images![k] }, [width, height, now[k].depthOrArrayLayers]);
    device.queue.submit([encoder.finish()]);
    this.half = { at, images: images! };
  }
}
