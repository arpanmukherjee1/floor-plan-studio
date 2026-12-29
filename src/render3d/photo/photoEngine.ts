/**
 * Runs the WebGPU path tracer on a canvas. Loaded on demand by PhotoView; knows nothing about React.
 * Follows the live camera, restarts when the camera or scene changes, and reports progress.
 */
import { ACESFilmicToneMapping, InstancedMesh, Mesh, Raycaster, Vector2, Vector3, type PerspectiveCamera, type Scene, type Texture } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { WebGPUPathTracer, type OIDNDenoiser } from 'three-gpu-pathtracer/webgpu';
import { PhysicalCamera } from 'three-gpu-pathtracer/src/objects/PhysicalCamera.js';
import { acceleratedRaycast } from 'three-mesh-bvh';
import { GenerateMeshBVHWorker } from 'three-mesh-bvh/worker';
import BVHWorker from 'three-mesh-bvh/src/workers/generateMeshBVH.worker.js?worker';
import type { CameraSetting } from '../lighting/exposure';
import { inView, stillCovered, type Viewpoint } from './inView';
import { aimAtWindows } from './lightSampling';
import type { OpenSky } from './openSky';
import { PhotoDenoiser } from './photoDenoiser';
import { buildPhotoScene } from './photoScene';
import type { PhotoStage } from './photoStore';

export interface PhotoOptions {
  width: number;
  height: number;
  samples: number;
  fStop: number | null;
  denoise: boolean;
}

const MAX_BOUNCES = 8;
const FILM_HEIGHT = 24; // mm
/** Brightest a single light path may be, in multiples of white. Rare brighter ones would leave specks. */
const BRIGHTEST_DIRECT = 25;
const BRIGHTEST_BOUNCED = 5;

/** The device exists but could not be opened; three.js fell back to WebGL, which can't path trace. */
export class NoWebGPU extends Error {}

/** A furnished house needs bigger buffers than WebGPU grants by default (128 MB); ask for all this GPU allows. */
async function bufferLimits(): Promise<Record<string, number>> {
  const gpu = (navigator as { gpu?: { requestAdapter: (o?: object) => Promise<{ limits: Record<string, number> } | null> } }).gpu;
  const limits = (await gpu?.requestAdapter())?.limits;
  if (!limits) return {};
  return { maxStorageBufferBindingSize: limits.maxStorageBufferBindingSize, maxBufferSize: limits.maxBufferSize };
}

/** Builds search trees off the main thread. The package's own worker address gets lost in Vite's bundling. */
class TreeWorker extends GenerateMeshBVHWorker {
  getWorker(): Worker {
    return new BVHWorker();
  }
}

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 30));

export class PhotoEngine {
  private camera = new PhysicalCamera();
  private built: (ReturnType<typeof buildPhotoScene> & { from: Viewpoint }) | null = null;
  private denoiser: PhotoDenoiser;
  private stopped = false;
  private frame = 0;
  private view = '';
  private options: PhotoOptions | null = null;
  private samples = 0;

  private constructor(
    private renderer: WebGPURenderer,
    private tracer: WebGPUPathTracer,
    private live: { scene: Scene; camera: PerspectiveCamera },
    onProgress: (stage: PhotoStage, samples: number) => void,
  ) {
    this.denoiser = new PhotoDenoiser(renderer, tracer);
    tracer.maxBounces = MAX_BOUNCES;
    tracer.setBVHWorker(TreeWorker);
    tracer.filterGlossyFactor = 1;
    tracer.targetFrameTime = 60; // the picture matters more than a fluid page here
    tracer.addEventListener('progress', (e) => {
      if (e.stage === 'rendering') {
        this.samples = e.samples?.avg ?? 0;
        onProgress('rendering', this.samples);
      } else onProgress(e.stage === 'denoising' ? 'cleaning' : e.stage, 0);
    });
    tracer.addEventListener('complete', () => onProgress('done', this.options?.samples ?? 0));
  }

  static async create(
    canvas: HTMLCanvasElement,
    live: { scene: Scene; camera: PerspectiveCamera },
    onProgress: (stage: PhotoStage, samples: number) => void,
    onFailed: (message: string) => void,
  ): Promise<PhotoEngine> {
    const renderer = new WebGPURenderer({ canvas, antialias: false, trackTimestamp: true, powerPreference: 'high-performance', requiredLimits: await bufferLimits() });
    await renderer.init();
    renderer.setPixelRatio(1);
    renderer.toneMapping = ACESFilmicToneMapping;
    if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) {
      renderer.dispose();
      throw new NoWebGPU();
    }
    const engine = new PhotoEngine(renderer, new WebGPUPathTracer(renderer), live, onProgress);
    // Without these the canvas would just stay black.
    const fail = (message: string) => {
      if (engine.stopped) return;
      engine.stop();
      onFailed(message);
    };
    renderer.onDeviceLost = (info) => {
      console.error('[photo] device lost:', info.message);
      fail('The graphics card stopped responding or ran out of memory. Try a smaller size, or close other tabs that use it.');
    };
    (renderer as unknown as { onError: (e: { message: string }) => void }).onError = (e) => {
      console.error('[photo] graphics error:', e.message);
      fail(/memory/i.test(e.message) ? 'The graphics card ran out of memory. Try a smaller size.' : 'The graphics card refused to render this scene. Updating the browser or the graphics driver may help.');
    };
    return engine;
  }

  /** (Re)capture the live scene. Call again after edits, and when `needsScene` says so. */
  async setScene(setting: CameraSetting, sky: OpenSky): Promise<void> {
    await nextFrame(); // collecting blocks the page for a moment; let it say so first
    if (this.stopped) return;
    const previous = this.built;
    const from = this.viewpoint();
    this.built = { ...buildPhotoScene(this.live.scene, setting.balance, inView(from, sky)), from };
    this.syncCamera();
    this.tracer.clampDirect = BRIGHTEST_DIRECT / setting.exposure;
    this.tracer.clampIndirect = BRIGHTEST_BOUNCED / setting.exposure;
    aimAtWindows(this.tracer, sky);
    await this.tracer.setScene(this.built.scene, this.camera);
    previous?.dispose();
    this.freeTextures();
    this.checkSize();
  }

  /** The tracer has copied every texture into one atlas; the single ones would only take up hundreds of megabytes. */
  private freeTextures(): void {
    const { textures } = (this.tracer as unknown as { _shadingModel: { textures: Texture[] } })._shadingModel;
    const store = (this.renderer as unknown as { _textures?: { _destroyTexture?: (t: Texture) => void } })._textures;
    textures.forEach((t) => store?._destroyTexture?.(t));
  }

  /** The camera left the part of the garden that was collected. */
  needsScene(): boolean {
    return !!this.built && !stillCovered(this.built.from, this.viewpoint());
  }

  private checkSize(): void {
    const { storage } = (this.tracer as unknown as { _bvhData: { storage: Record<string, { value?: { array?: { byteLength: number } } }> } })._bvhData;
    const { limits } = (this.renderer.backend as unknown as { device: GPUDevice }).device;
    const largest = Math.max(...Object.values(storage).map((s) => s.value?.array?.byteLength ?? 0));
    if (largest > limits.maxStorageBufferBindingSize)
      throw new Error(`This scene is too detailed for the graphics card (${Math.round(largest / 1e6)} MB, it takes ${Math.round(limits.maxStorageBufferBindingSize / 1e6)} MB). Remove some detailed items or uploaded models.`);
  }

  configure(options: PhotoOptions): void {
    const before = this.options;
    this.options = options;
    if (before?.width !== options.width || before.height !== options.height) this.renderer.setSize(options.width, options.height, false);
    if (this.tracer.maxSamples !== options.samples) this.denoiser.setGoal(options.samples);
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
      }
      this.tracer.renderSample();
      if (this.options?.denoise) this.denoiser.follow(this.samples, this.options.samples);
    };
    tick();
  }

  /** The picture as shown, at full render resolution. */
  async toPng(): Promise<Blob> {
    if (this.options?.denoise && this.samples > 0 && this.samples < this.options.samples) this.denoiser.run(); // saved early
    this.tracer.renderSample(); // a WebGPU canvas can only be read right after drawing
    const blob = await new Promise<Blob | null>((resolve) => this.renderer.domElement.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The browser could not encode the picture.');
    return blob;
  }

  private stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.frame);
  }

  dispose(): void {
    this.stop();
    // The tracer may still be reading its sample counter back; freeing buffers under it raises errors.
    setTimeout(() => {
      this.tracer.dispose();
      this.denoiser.dispose();
      const { device } = this.renderer.backend as unknown as { device?: GPUDevice };
      this.renderer.dispose();
      device?.destroy(); // now rather than when the garbage collector gets to it: this is close to a gigabyte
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
    if (o?.fStop) c.focusDistance = this.focus();
    c.fStop = o?.fStop ?? 1e6;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return true;
  }

  /** Distance to whatever is in the middle of the picture. */
  private focus(): number {
    const ray = new Raycaster();
    ray.firstHitOnly = true;
    ray.near = 0.2;
    ray.setFromCamera(new Vector2(0, 0), this.live.camera);
    // Grass and leaves would take too long to test, and nobody focuses on them.
    const solid = this.built?.scene.children.filter((o): o is Mesh => o instanceof Mesh && !(o instanceof InstancedMesh)) ?? [];
    solid.forEach((m) => (m.raycast = acceleratedRaycast));
    return ray.intersectObjects(solid, false)[0]?.distance ?? 4;
  }

  private viewpoint(): Viewpoint {
    const { camera } = this.live;
    const forward = camera.getWorldDirection(new Vector3());
    const aspect = this.options ? this.options.width / this.options.height : camera.aspect;
    return {
      position: camera.position.toArray(),
      heading: Math.atan2(forward.z, forward.x),
      half: Math.atan(Math.tan((camera.fov * Math.PI) / 360) * aspect),
      steep: Math.abs(forward.y) > 0.5,
    };
  }
}
