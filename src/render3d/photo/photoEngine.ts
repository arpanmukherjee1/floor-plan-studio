/**
 * Runs the WebGPU path tracer on a canvas. Loaded on demand by PhotoView; knows nothing about React.
 * Follows the live camera, restarts when the camera or scene changes, and reports progress.
 */
import { ACESFilmicToneMapping, HalfFloatType, Raycaster, Vector2, type Box3, type PerspectiveCamera, type Scene } from 'three';
import { RenderTarget, WebGPURenderer, type StorageArrayTexture } from 'three/webgpu';
import { WebGPUPathTracer, type OIDNDenoiser } from 'three-gpu-pathtracer/webgpu';
import { PhysicalCamera } from 'three-gpu-pathtracer/src/objects/PhysicalCamera.js';
import type { CameraSetting } from '../lighting/exposure';
import { buildPhotoScene } from './photoScene';
import { favourIndoorLights } from './lightSampling';
import type { PhotoStage } from './photoStore';
import { WaveletDenoiser } from './WaveletDenoiser';

export interface PhotoOptions {
  width: number;
  height: number;
  samples: number;
  fStop: number | null;
  denoise: boolean;
}

const MAX_BOUNCES = 8;
/** Show a cleaned-up preview at this many samples, then each time the count has grown by half. */
const FIRST_PREVIEW = 4;
const FILM_HEIGHT = 24; // mm

/** The device exists but could not be opened; three.js fell back to WebGL, which can't path trace. */
export class NoWebGPU extends Error {}

/** A furnished house needs bigger buffers than WebGPU grants by default (128 MB); ask for all this GPU allows. */
async function bufferLimits(): Promise<Record<string, number>> {
  const gpu = (navigator as { gpu?: { requestAdapter: (o: object) => Promise<{ limits: Record<string, number> } | null> } }).gpu;
  const limits = (await gpu?.requestAdapter({ powerPreference: 'high-performance' }))?.limits;
  if (!limits) return {};
  return { maxStorageBufferBindingSize: limits.maxStorageBufferBindingSize, maxBufferSize: limits.maxBufferSize };
}

export class PhotoEngine {
  private camera = new PhysicalCamera();
  private built: ReturnType<typeof buildPhotoScene> | null = null;
  private denoiser = new WaveletDenoiser();
  private stopped = false;
  private frame = 0;
  private view = '';
  private options: PhotoOptions | null = null;
  private samples = 0;
  private nextPreview = FIRST_PREVIEW;
  private previewTarget = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });

  private constructor(
    private renderer: WebGPURenderer,
    private tracer: WebGPUPathTracer,
    private live: { scene: Scene; camera: PerspectiveCamera },
    onProgress: (stage: PhotoStage, samples: number) => void,
  ) {
    tracer.maxBounces = MAX_BOUNCES;
    tracer.filterGlossyFactor = 1;
    tracer.targetFrameTime = 60; // the picture matters more than a fluid page here
    tracer.addEventListener('progress', (e) => {
      if (e.stage === 'rendering') {
        this.samples = e.samples?.avg ?? 0;
        if (!this.samples) this.nextPreview = FIRST_PREVIEW;
        onProgress('rendering', this.samples);
      } else onProgress(e.stage === 'denoising' ? 'cleaning' : e.stage, 0);
    });
    tracer.addEventListener('complete', () => onProgress('done', this.options?.samples ?? 0));
  }

  static async create(
    canvas: HTMLCanvasElement,
    live: { scene: Scene; camera: PerspectiveCamera },
    /** The rooms, to spend light samples wisely indoors. */
    building: Box3,
    onProgress: (stage: PhotoStage, samples: number) => void,
    onLost: (message: string) => void,
  ): Promise<PhotoEngine> {
    const renderer = new WebGPURenderer({ canvas, antialias: false, trackTimestamp: true, powerPreference: 'high-performance', requiredLimits: await bufferLimits() });
    await renderer.init();
    renderer.setPixelRatio(1);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.onDeviceLost = (info) => onLost(info.message ?? 'The graphics device was lost.');
    if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) {
      renderer.dispose();
      throw new NoWebGPU();
    }
    const tracer = new WebGPUPathTracer(renderer);
    favourIndoorLights(tracer, building);
    return new PhotoEngine(renderer, tracer, live, onProgress);
  }

  /** (Re)capture the live scene. Call again after edits. */
  async setScene(setting: CameraSetting): Promise<void> {
    const previous = this.built;
    this.built = buildPhotoScene(this.live.scene, setting.balance);
    this.syncCamera();
    await this.tracer.setScene(this.built.scene, this.camera);
    previous?.dispose();
  }

  configure(options: PhotoOptions): void {
    const before = this.options;
    this.options = options;
    if (before?.width !== options.width || before.height !== options.height) this.renderer.setSize(options.width, options.height, false);
    if (this.tracer.maxSamples !== options.samples) this.tracer.maxSamples = options.samples;
    if (!before || before.denoise !== options.denoise) this.tracer.setDenoiser(options.denoise ? (this.denoiser as unknown as OIDNDenoiser) : null);
    this.view = ''; // re-read the camera: aspect and aperture may differ
  }

  setExposure(exposure: number): void {
    this.renderer.toneMappingExposure = exposure;
  }

  start(): void {
    const tick = () => {
      if (this.stopped) return;
      this.frame = requestAnimationFrame(tick);
      if (this.built && this.syncCamera()) {
        this.tracer.updateCamera();
        this.samples = 0;
        this.nextPreview = FIRST_PREVIEW;
      }
      this.tracer.renderSample();
      if (this.options?.denoise && this.samples >= this.nextPreview && this.samples < this.options.samples) this.preview();
    };
    tick();
  }

  private preview(): void {
    this.nextPreview = this.samples * 1.5;
    const aux = (this.tracer as unknown as { _pathTracer?: { auxTarget?: StorageArrayTexture } })._pathTracer?.auxTarget;
    if (!aux) return;
    this.tracer.renderTo(this.previewTarget, { output: 'accumulated' });
    this.denoiser.run(this.previewTarget.texture, aux);
  }

  /** The picture as shown, at full render resolution. */
  async toPng(): Promise<Blob> {
    if (this.options?.denoise && this.samples > 0 && this.samples < this.options.samples) this.preview(); // saved early
    this.tracer.renderSample(); // a WebGPU canvas can only be read right after drawing
    const blob = await new Promise<Blob | null>((resolve) => this.renderer.domElement.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The browser could not encode the picture.');
    return blob;
  }

  dispose(): void {
    this.stopped = true;
    cancelAnimationFrame(this.frame);
    // The tracer may still be reading its sample counter back; freeing buffers under it raises errors.
    setTimeout(() => {
      this.tracer.dispose();
      this.denoiser.dispose();
      this.previewTarget.dispose();
      this.renderer.dispose();
      this.built?.dispose();
    }, 500);
  }

  /** Copy the live camera. True when the picture has to restart. */
  private syncCamera(): boolean {
    const { camera } = this.live;
    const o = this.options;
    camera.updateMatrixWorld();
    const key = `${camera.matrixWorld.elements.map((e) => e.toFixed(5)).join()}|${camera.fov}|${o?.width}x${o?.height}|${o?.fStop}`;
    if (key === this.view) return false;
    this.view = key;
    const c = this.camera;
    camera.matrixWorld.decompose(c.position, c.quaternion, c.scale);
    c.near = camera.near;
    c.far = camera.far;
    c.fov = camera.fov;
    c.aspect = o ? o.width / o.height : camera.aspect;
    c.filmGauge = FILM_HEIGHT * Math.max(1, c.aspect);
    c.focusDistance = this.focus();
    c.fStop = o?.fStop ?? 1e6;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return true;
  }

  /** Distance to whatever is in the middle of the picture. */
  private focus(): number {
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(0, 0), this.live.camera);
    const hits = this.built ? ray.intersectObjects(this.built.scene.children, true) : [];
    return hits.find((h) => h.distance > 0.2)?.distance ?? 4;
  }
}
