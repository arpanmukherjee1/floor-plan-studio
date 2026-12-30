/**
 * Draws the picture: ambient occlusion, bloom, tone mapping, anti-aliasing, and the automatic exposure.
 *
 * Takes over rendering from react-three-fiber to save power and gain quality on laptops: while something
 * moves it draws at screen resolution with quality that adapts to the GPU; once still it draws one
 * supersampled frame and then nothing until the scene changes. Tells cameraBridge when the picture is final.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BloomEffect, Effect, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { HalfFloatType, Matrix4, NoToneMapping, Uniform, Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import type { Quality } from '../../types/model';
import { cameraBridge } from '../cameras/cameraBridge';
import { useViewStore } from '../../state/viewStore';
import type { CameraSetting } from './exposure';
import { FILM_LOOK, HIGHLIGHTS } from './filmLook';
import { lightingState, useLightingStore, type QualityTier } from './lightingStore';
import { Mirrors } from './mirrors';

const STILL_AFTER = 0.25; // s without movement before the supersampled frame
const STILL_SCALE = 2;
const STILL_SAMPLES = 4; // per pixel on top: hairline gaps in joinery break up into dashes without
const SLOW_FRAME = 34; // ms; slower than this for a while -> lower the tier
const WINDOW = 40; // frames averaged for that decision
const BLOOM = 0.2;
const EXPOSURE_SPEED = 3.5; // 1/s

const TIERS: Record<QualityTier, { scale: number; ao: boolean; bloom: boolean }> = {
  0: { scale: 1, ao: true, bloom: true },
  1: { scale: 0.8, ao: true, bloom: false },
  2: { scale: 0.7, ao: false, bloom: false },
};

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

class Pipeline {
  readonly composer: EffectComposer;
  /** One each for moving and still pictures: changing the quality of one compiles its shaders again, a visible hitch. */
  private ao: { moving: N8AOPostPass; still: N8AOPostPass };
  private mirrors: Mirrors;
  private bloom: BloomEffect;
  private balance = new WhiteBalance();
  private highlights = new Highlights();
  private size = '';

  constructor(private gl: WebGLRenderer, scene: Scene, private camera: PerspectiveCamera) {
    this.mirrors = new Mirrors(gl, scene);
    this.composer = new EffectComposer(gl, { frameBufferType: HalfFloatType, multisampling: 0 });
    this.composer.addPass(new RenderPass(scene, camera));
    const occlusion = (quality: 'High' | 'Performance') => {
      const ao = new N8AOPostPass(scene, camera);
      Object.assign(ao.configuration, { aoRadius: 0.9, distanceFalloff: 0.7, intensity: 3, gammaCorrection: false, halfRes: quality === 'Performance' });
      ao.configuration.color.set('#0b0705');
      ao.setQualityMode(quality);
      this.composer.addPass(ao);
      return ao;
    };
    this.ao = { moving: occlusion('Performance'), still: occlusion('High') };
    this.bloom = new BloomEffect({ intensity: BLOOM, radius: 0.72, mipmapBlur: true });
    this.composer.addPass(new EffectPass(camera, this.balance, this.highlights, this.bloom, new ToneMappingEffect({ mode: ToneMappingMode.AGX }), new FilmLook()));
    this.composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH })));
  }

  render(width: number, height: number, still: boolean, { exposure, balance }: CameraSetting, dt: number): void {
    const { outputHeight } = lightingState;
    const tier = TIERS[still || outputHeight ? 0 : lightingState.tier];
    const scale = outputHeight ? outputHeight / height : still ? STILL_SCALE : tier.scale * Math.min(1.25, window.devicePixelRatio);
    const size = `${width}x${height}@${scale}`;
    if (size !== this.size || this.gl.getPixelRatio() !== scale) {
      this.size = size;
      this.gl.setPixelRatio(scale);
      this.composer.multisampling = still ? STILL_SAMPLES : 0;
      this.composer.setSize(width, height, false);
    }
    this.ao.moving.enabled = tier.ao && !still;
    this.ao.still.enabled = still;
    this.bloom.intensity = tier.bloom ? BLOOM : 0;
    // Bloom looks at the exposed picture, not at raw scene light. Only bulbs and glints glow: a daylit window
    // that does veils the whole room in mist.
    this.bloom.luminanceMaterial.threshold = 5 / exposure;
    this.bloom.luminanceMaterial.smoothing = 3 / exposure;
    this.highlights.setExposure(exposure);
    this.balance.gain.set(...balance);
    this.gl.toneMapping = NoToneMapping;
    this.gl.toneMappingExposure = exposure;
    // Not while the first light is being baked: the GPU is busy and the reflection would be dark anyway.
    if (lightingState.rooms.size) this.mirrors.render(this.camera, width * scale, height * scale, !still);
    this.composer.render(dt);
  }

  dispose(): void {
    this.mirrors.dispose();
    this.composer.dispose();
  }
}

export function FrameLoop({ quality }: { quality: Quality }) {
  const { gl, scene, camera } = useThree();
  const pipeline = useRef<Pipeline | null>(null);
  const run = useRef({ view: new Matrix4(), size: '', stillFor: 0, stillDrawn: false, frames: 0, time: 0 });

  useEffect(() => {
    if (quality !== 'realistic') return;
    const p = new Pipeline(gl, scene, camera as PerspectiveCamera);
    pipeline.current = p;
    lightingState.tier = 0;
    lightingState.dirty = lightingState.snapExposure = true;
    return () => {
      pipeline.current = null;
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
    const dt = saving ? 1 / 30 : delta;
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
      if (gl.getPixelRatio() !== STILL_SCALE) gl.setPixelRatio(STILL_SCALE); // cheap scene: supersample all the time
      gl.render(scene, camera);
      if (quality === 'flat') cameraBridge.ready = true;
      handOver();
      return;
    }

    if (!lightingState.compiled) {
      cameraBridge.ready = false;
      return;
    }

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

    if (moving || adapting || lightingState.dirty) {
      lightingState.dirty = false;
      r.stillFor = 0;
      r.stillDrawn = false;
      p.render(size.width, size.height, false, current, dt);
      if (moving && !saving) adaptTier(r, dt);
      // where something always turns or swings, it never gets still
      waited.current += delta;
      if (!moving && !adapting && waited.current > 1) handOver();
      return;
    }
    r.stillFor += dt;
    if ((!r.stillDrawn || wanted.current) && r.stillFor > STILL_AFTER) {
      r.stillDrawn = true;
      p.render(size.width, size.height, true, current, dt);
      handOver();
    }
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
  if (average > SLOW_FRAME && lightingState.tier < 2) lightingState.tier = (lightingState.tier + 1) as QualityTier;
  r.frames = r.time = 0;
}
