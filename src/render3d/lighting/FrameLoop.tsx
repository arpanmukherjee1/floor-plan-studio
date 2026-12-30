/**
 * Draws the picture: ambient occlusion, bloom, tone mapping, anti-aliasing, and the automatic exposure.
 *
 * Takes over rendering from react-three-fiber to save power and gain quality on laptops: while something
 * moves it draws at screen resolution with quality that adapts to the GPU; once still it refines the picture over
 * a number of frames and then draws nothing until the scene changes. Tells cameraBridge when the picture is final.
 * Moving and still pictures have effects and buffers of their own: resizing shared ones made every start and stop jerk.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BloomEffect, Effect, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { HalfFloatType, Matrix4, NoToneMapping, Uniform, Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import type { Quality } from '../../types/model';
import { cameraBridge } from '../cameras/cameraBridge';
import { useViewStore } from '../../state/viewStore';
import { whenIdle } from '../idleWork';
import { itemsPending } from '../items/prepareItems';
import { AccumulatePass, pixelShift } from './accumulate';
import type { CameraSetting } from './exposure';
import { FILM_LOOK, HIGHLIGHTS } from './filmLook';
import { FrameQueue } from './frameQueue';
import { compileEffects } from './gettingReady';
import { lightingState, useLightingStore, type QualityTier } from './lightingStore';
import { Mirrors } from './mirrors';

const STILL_AFTER = 0.25; // s without movement before the picture is refined
const STILL_FRAMES = 16; // averaged for it, each a fraction of a pixel aside: hairline gaps in joinery break up into dashes with few
const PRINT_SCALE = 2; // pictures that are saved are drawn in one go, which takes a slow GPU a second
const PRINT_SAMPLES = 4; // per pixel on top
const SLOW_FRAME = 34; // ms; slower than this for a while -> lower the tier
const VERY_SLOW_FRAME = 60; // ms; -> two tiers at once
const WINDOW = 15; // frames averaged for that decision
const TIER_KEY = 'fp.movingQuality';
const BLOOM = 0.2;
const EXPOSURE_SPEED = 3.5; // 1/s

const TIERS: Record<QualityTier, { scale: number; ao: boolean; bloom: boolean }> = {
  0: { scale: 1, ao: true, bloom: true },
  1: { scale: 0.8, ao: true, bloom: false },
  2: { scale: 0.7, ao: false, bloom: false },
  3: { scale: 0.55, ao: false, bloom: false },
};

const BUILT_IN_GPU = /intel(?!.*\barc\b)|swiftshader|mali|adreno|powervr/i;

/** One better than what this machine ended up with last time: it may have been busy then. */
function firstTier(gl: WebGLRenderer): QualityTier {
  let last: string | null = null;
  try {
    last = localStorage.getItem(TIER_KEY);
  } catch {
    // storage is blocked
  }
  if (last !== null) return Math.min(2, Math.max(0, Number(last) - 1 || 0)) as QualityTier;
  // Finding out by trial takes seconds of stutter, and graphics built into the processor always end up there.
  const context = gl.getContext();
  const info = context.getExtension('WEBGL_debug_renderer_info');
  return info && BUILT_IN_GPU.test(String(context.getParameter(info.UNMASKED_RENDERER_WEBGL))) ? 2 : 0;
}

function rememberTier(tier: QualityTier): void {
  try {
    localStorage.setItem(TIER_KEY, String(tier));
  } catch {
    // storage is blocked: it is found out again next time
  }
}

/** Tones down colour casts, like a camera's white balance. Runs before tone mapping. */
class WhiteBalance extends Effect {
  readonly gain = new Vector3(1, 1, 1);
  constructor() {
    super('WhiteBalance', 'uniform vec3 gain; void mainImage(const in vec4 c, const in vec2 uv, out vec4 o) { o = vec4(c.rgb * gain, c.a); }', {
      uniforms: new Map([['gain', new Uniform(null as unknown)]]),
    });
    this.uniforms.get('gain')!.value = this.gain;
  }
}

/** Keeps windows and lamps from burning out (see filmLook.ts). Runs before tone mapping. */
class Highlights extends Effect {
  private exposure = new Uniform(1);
  constructor() {
    const [from, strength] = [HIGHLIGHTS.from.toFixed(3), HIGHLIGHTS.strength.toFixed(3)];
    super('Highlights', `uniform float exposure; void mainImage(const in vec4 c, const in vec2 uv, out vec4 o) {
      float l = max(max(c.r, c.g), max(c.b, 1e-6)) * exposure;
      float over = max(l - ${from}, 0.0);
      o = vec4(c.rgb * (min(l, ${from}) + over / (1.0 + over * ${strength})) / l, c.a);
    }`);
    this.uniforms.set('exposure', this.exposure);
  }
  setExposure(exposure: number): void {
    this.exposure.value = exposure;
  }
}

/** Contrast and colour on top of AgX (see filmLook.ts). Runs after tone mapping. */
class FilmLook extends Effect {
  constructor() {
    super('FilmLook', `void mainImage(const in vec4 c, const in vec2 uv, out vec4 o) {
      vec3 v = pow(max(c.rgb, 0.0), vec3(1.0 / 2.2));
      float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
      v = clamp(l + (v - l) * ${FILM_LOOK.saturation.toFixed(3)}, 0.0, 1.0);
      v = mix(v, v * v * (3.0 - 2.0 * v), ${FILM_LOOK.contrast.toFixed(3)});
      o = vec4(pow(v, vec3(2.2)), c.a);
    }`);
  }
}

/** Bloom that costs nothing while it is turned off. */
class Bloom extends BloomEffect {
  override update(...args: Parameters<BloomEffect['update']>): void {
    if (this.intensity > 0) super.update(...args);
  }
}

/** The effects for one kind of picture, with buffers that keep their size while the other kind is drawn. */
class Effects {
  readonly composer: EffectComposer;
  readonly average: AccumulatePass | null = null;
  private ao: N8AOPostPass;
  private bloom = new Bloom({ intensity: BLOOM, radius: 0.72, mipmapBlur: true });
  private balance = new WhiteBalance();
  private highlights = new Highlights();
  private size = '';

  constructor(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, kind: 'moving' | 'still' | 'print') {
    const still = kind !== 'moving';
    this.composer = new EffectComposer(gl, { frameBufferType: HalfFloatType, multisampling: kind === 'print' ? PRINT_SAMPLES : 0 });
    this.composer.addPass(new RenderPass(scene, camera));
    this.ao = new N8AOPostPass(scene, camera);
    Object.assign(this.ao.configuration, { aoRadius: 0.9, distanceFalloff: 0.7, intensity: 3, gammaCorrection: false, halfRes: !still });
    this.ao.configuration.color.set('#0b0705');
    this.ao.setQualityMode(still ? 'High' : 'Performance');
    this.composer.addPass(this.ao);
    this.composer.addPass(new EffectPass(camera, this.balance, this.highlights, this.bloom, new ToneMappingEffect({ mode: ToneMappingMode.AGX }), new FilmLook()));
    this.composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH })));
    if (kind === 'still') this.composer.addPass((this.average = new AccumulatePass()));
  }

  /** `scale`: pixels per CSS pixel, which the renderer is set to already. */
  render(width: number, height: number, scale: number, look: { ao: boolean; bloom: boolean }, { exposure, balance }: CameraSetting, dt: number): void {
    const size = `${width}x${height}@${scale}`;
    if (size !== this.size) {
      this.size = size;
      this.composer.setSize(width, height, false);
    }
    this.ao.enabled = look.ao;
    this.bloom.intensity = look.bloom ? BLOOM : 0;
    // Bloom looks at the exposed picture, not at raw scene light. Only bulbs and glints glow: a daylit window
    // that does veils the whole room in mist.
    this.bloom.luminanceMaterial.threshold = 5 / exposure;
    this.bloom.luminanceMaterial.smoothing = 3 / exposure;
    this.highlights.setExposure(exposure);
    this.balance.gain.set(...balance);
    this.composer.render(dt);
  }
}

const screenScale = (): number => Math.min(1.25, window.devicePixelRatio);

class Pipeline {
  private moving: Effects;
  /** Made in a quiet moment, or when first needed. */
  private still: Effects | null = null;
  private mirrors: Mirrors;
  readonly queue: FrameQueue;

  constructor(private gl: WebGLRenderer, private scene: Scene, private camera: PerspectiveCamera) {
    this.mirrors = new Mirrors(gl, scene);
    this.queue = new FrameQueue(gl.getContext() as WebGL2RenderingContext);
    this.moving = new Effects(gl, scene, camera, 'moving');
    compileEffects(gl, this.moving.composer.passes);
  }

  /** Makes what the still picture needs before the view first rests. */
  prepareStill(): Effects {
    if (!this.still) {
      this.still = new Effects(this.gl, this.scene, this.camera, 'still');
      compileEffects(this.gl, this.still.composer.passes);
    }
    return this.still;
  }

  /** A frame of a picture that moves. */
  render(width: number, height: number, setting: CameraSetting, dt: number): void {
    const { outputHeight } = lightingState;
    const tier = TIERS[outputHeight ? 0 : lightingState.tier];
    this.draw(this.moving, width, height, outputHeight ? outputHeight / height : tier.scale * screenScale(), tier, setting, dt, 'coarse');
  }

  /** The `n`-th frame of a still picture, which gets better with each. */
  refine(n: number, width: number, height: number, setting: CameraSetting, dt: number): void {
    const still = this.prepareStill();
    if (n === 0) still.average!.restart();
    const scale = Math.max(1, Math.min(2, window.devicePixelRatio));
    this.camera.setViewOffset(width, height, ...pixelShift(n).map((s) => s / scale) as [number, number], width, height);
    try {
      this.draw(still, width, height, scale, TIERS[0], setting, dt, n === 0 ? 'fine' : 'keep');
    } finally {
      this.camera.clearViewOffset();
    }
  }

  /** The whole still picture in one frame, larger than the screen. */
  print(width: number, height: number, setting: CameraSetting, dt: number): void {
    const print = new Effects(this.gl, this.scene, this.camera, 'print');
    this.draw(print, width, height, PRINT_SCALE, TIERS[0], setting, dt, 'fine');
    print.composer.dispose();
  }

  private draw(effects: Effects, width: number, height: number, scale: number, look: (typeof TIERS)[QualityTier], setting: CameraSetting, dt: number, mirrors: 'coarse' | 'fine' | 'keep'): void {
    if (this.gl.getPixelRatio() !== scale) this.gl.setPixelRatio(scale);
    this.gl.toneMapping = NoToneMapping;
    this.gl.toneMappingExposure = setting.exposure;
    // Not while the first light is being baked: the GPU is busy and the reflection would be dark anyway.
    if (lightingState.rooms.size && mirrors !== 'keep') this.mirrors.render(this.camera, width * scale, height * scale, mirrors === 'coarse');
    effects.render(width, height, scale, look, setting, dt);
    this.queue.drawn();
  }

  dispose(): void {
    this.queue.dispose();
    this.mirrors.dispose();
    this.moving.composer.dispose();
    this.still?.composer.dispose();
  }
}

export function FrameLoop({ quality }: { quality: Quality }) {
  const { gl, scene, camera } = useThree();
  const pipeline = useRef<Pipeline | null>(null);
  const run = useRef({ view: new Matrix4(), size: '', stillFor: 0, refined: 0, frames: 0, time: 0, sinceDrawn: 0 });

  useEffect(() => {
    if (quality !== 'realistic') return;
    const p = new Pipeline(gl, scene, camera as PerspectiveCamera);
    pipeline.current = p;
    lightingState.tier = firstTier(gl);
    lightingState.dirty = lightingState.snapExposure = true;
    const forget = whenIdle(() => {
      p.prepareStill();
      return false;
    });
    return () => {
      forget();
      pipeline.current = null;
      lightingState.moving = false;
      p.dispose();
    };
  }, [gl, scene, camera, quality]);

  useEffect(() => useLightingStore.subscribe(() => (lightingState.dirty = true)), []);

  const wanted = useRef<((picture: HTMLCanvasElement) => void) | null>(null);
  const waited = useRef(0); // s
  useEffect(() => {
    cameraBridge.capture = () => new Promise((done) => ([wanted.current, waited.current] = [done, 0]));
    return () => void (cameraBridge.capture = null);
  }, []);
  /** The drawing buffer is only readable in the frame that drew it. */
  const handOver = () => {
    if (!wanted.current) return;
    const copy = document.createElement('canvas');
    [copy.width, copy.height] = [gl.domElement.width, gl.domElement.height];
    copy.getContext('2d')?.drawImage(gl.domElement, 0, 0);
    wanted.current(copy);
    wanted.current = null;
  };

  useFrame(({ size }, delta) => {
    // a saved film has its own steady time
    const saving = !!lightingState.outputHeight;
    const r = run.current;
    if (useViewStore.getState().threeD.render === 'photo') {
      // Hidden under the photo. Draw only to refresh shadow maps, which the light bake waits for.
      if (gl.shadowMap.needsUpdate) gl.render(scene, camera);
      lightingState.dirty = true;
      return;
    }
    const p = pipeline.current;
    if (!p) {
      gl.toneMapping = NoToneMapping;
      if (gl.getPixelRatio() !== PRINT_SCALE) gl.setPixelRatio(PRINT_SCALE); // cheap scene: supersample all the time
      gl.render(scene, camera);
      if (quality === 'flat') cameraBridge.ready = !itemsPending();
      handOver();
      return;
    }

    if (!lightingState.compiled) {
      cameraBridge.ready = false;
      return;
    }

    // The camera is looked at when there is room to draw, so the next picture shows where it is by then.
    r.sinceDrawn += delta;
    if (!saving && !p.queue.free) return;
    const passed = r.sinceDrawn; // s since the last frame that was drawn
    const dt = saving ? 1 / 30 : passed;
    r.sinceDrawn = 0;

    // Between two frames of a video there is nothing to show, and drawing would starve the video encoder.
    if (saving && !lightingState.dirty) return;

    // exposure eases like an eye adapting, or jumps after a camera cut
    const { current, target } = lightingState;
    const exposure = target.exposure * 2 ** useLightingStore.getState().exposure;
    const ease = lightingState.snapExposure ? 1 : 1 - Math.exp(-dt * EXPOSURE_SPEED);
    current.exposure *= (exposure / current.exposure) ** ease;
    for (let c = 0; c < 3; c++) current.balance[c] += (target.balance[c] - current.balance[c]) * ease;
    const adapting = Math.abs(Math.log(current.exposure / exposure)) > 0.01;
    lightingState.snapExposure = false;
    cameraBridge.ready = lightingState.baked && !adapting;

    camera.updateMatrixWorld();
    const view = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const sizeKey = `${size.width}x${size.height}`;
    const moving = !matrixClose(view, r.view) || sizeKey !== r.size;
    r.view.copy(view);
    r.size = sizeKey;
    lightingState.moving = moving;

    if (moving || adapting || lightingState.dirty) {
      lightingState.dirty = false;
      r.stillFor = 0;
      r.refined = 0;
      p.render(size.width, size.height, current, dt);
      if (moving && !saving) adaptTier(r, dt);
      // where something always turns or swings, it never gets still
      waited.current += passed;
      if (!moving && !adapting && waited.current > 1) handOver();
      return;
    }
    r.stillFor += dt;
    if (r.stillFor <= STILL_AFTER) return;
    if (wanted.current) {
      p.print(size.width, size.height, current, dt);
      handOver();
      r.refined = STILL_FRAMES;
    } else if (r.refined < STILL_FRAMES) p.refine(r.refined++, size.width, size.height, current, dt);
  }, 1);

  return null;
}

function matrixClose(a: Matrix4, b: Matrix4): boolean {
  return a.elements.every((e, i) => Math.abs(e - b.elements[i]) < 1e-6);
}

/** Step quality down when moving is slow. Never back up by itself: that would flicker between looks. */
function adaptTier(r: { frames: number; time: number }, dt: number): void {
  if (dt > 0.25) return; // a hitch (compile, tab switch), not a speed
  r.frames++;
  r.time += dt * 1000;
  if (r.frames < WINDOW) return;
  const average = r.time / r.frames;
  lightingState.frameTime = average;
  if (average > SLOW_FRAME && lightingState.tier < 3) {
    lightingState.tier = Math.min(3, lightingState.tier + (average > VERY_SLOW_FRAME ? 2 : 1)) as QualityTier;
    rememberTier(lightingState.tier);
  }
  r.frames = r.time = 0;
}
