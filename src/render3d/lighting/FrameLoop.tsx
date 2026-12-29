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
import { HalfFloatType, Matrix4, NoToneMapping, Uniform, Vector3, type Camera, type Scene, type WebGLRenderer } from 'three';
import type { Quality } from '../../types/model';
import { cameraBridge } from '../cameras/cameraBridge';
import { useViewStore } from '../../state/viewStore';
import type { CameraSetting } from './exposure';
import { lightingState, useLightingStore, type QualityTier } from './lightingStore';

const STILL_AFTER = 0.25; // s without movement before the supersampled frame
const STILL_SCALE = 2;
const SLOW_FRAME = 34; // ms; slower than this for a while -> lower the tier
const WINDOW = 40; // frames averaged for that decision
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

class Pipeline {
  readonly composer: EffectComposer;
  private ao: N8AOPostPass;
  private bloom: BloomEffect;
  private balance = new WhiteBalance();
  private size = '';
  private still = false;

  constructor(private gl: WebGLRenderer, scene: Scene, camera: Camera) {
    this.composer = new EffectComposer(gl, { frameBufferType: HalfFloatType, multisampling: 0 });
    this.composer.addPass(new RenderPass(scene, camera));
    this.ao = new N8AOPostPass(scene, camera);
    Object.assign(this.ao.configuration, { aoRadius: 0.9, distanceFalloff: 0.7, intensity: 2.2, gammaCorrection: false });
    this.ao.configuration.color.set('#0b0705');
    this.composer.addPass(this.ao);
    this.bloom = new BloomEffect({ luminanceThreshold: 1.1, luminanceSmoothing: 0.4, intensity: 0.35, radius: 0.72, mipmapBlur: true });
    this.composer.addPass(new EffectPass(camera, this.balance, this.bloom, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));
    this.composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH })));
  }

  render(width: number, height: number, still: boolean, { exposure, balance }: CameraSetting, dt: number): void {
    const tier = TIERS[still ? 0 : lightingState.tier];
    const scale = still ? STILL_SCALE : tier.scale * Math.min(1.25, window.devicePixelRatio);
    const size = `${width}x${height}@${scale}`;
    if (still !== this.still || this.size === '') {
      this.ao.setQualityMode(still ? 'High' : 'Performance');
      this.ao.configuration.halfRes = !still;
      this.still = still;
    }
    if (size !== this.size || this.gl.getPixelRatio() !== scale) {
      this.size = size;
      this.gl.setPixelRatio(scale);
      this.composer.setSize(width, height, false);
    }
    this.ao.enabled = tier.ao;
    this.bloom.intensity = tier.bloom ? 0.35 : 0;
    // Bloom looks at the exposed picture, not at raw scene light.
    this.bloom.luminanceMaterial.threshold = 1.6 / exposure;
    this.bloom.luminanceMaterial.smoothing = 0.8 / exposure;
    this.balance.gain.set(...balance);
    this.gl.toneMapping = NoToneMapping;
    this.gl.toneMappingExposure = exposure;
    this.composer.render(dt);
  }

  dispose(): void {
    this.composer.dispose();
  }
}

export function FrameLoop({ quality }: { quality: Quality }) {
  const { gl, scene, camera } = useThree();
  const pipeline = useRef<Pipeline | null>(null);
  const run = useRef({ view: new Matrix4(), size: '', stillFor: 0, stillDrawn: false, frames: 0, time: 0 });

  useEffect(() => {
    if (quality !== 'realistic') return;
    const p = new Pipeline(gl, scene, camera);
    pipeline.current = p;
    lightingState.tier = 0;
    lightingState.dirty = lightingState.snapExposure = true;
    return () => {
      pipeline.current = null;
      p.dispose();
    };
  }, [gl, scene, camera, quality]);

  useEffect(() => useLightingStore.subscribe(() => (lightingState.dirty = true)), []);

  useFrame(({ size }, dt) => {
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
      return;
    }

    if (!lightingState.compiled) {
      cameraBridge.ready = false;
      return;
    }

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
      if (moving) adaptTier(r, dt);
      return;
    }
    r.stillFor += dt;
    if (!r.stillDrawn && r.stillFor > STILL_AFTER) {
      r.stillDrawn = true;
      p.render(size.width, size.height, true, current, dt);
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
