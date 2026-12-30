/**
 * Keeps the baked indirect light in step with the scene: watches for changes, redraws shadow maps at once,
 * rebakes when things settle, and hands the finished bake to the shaders. Also decides which exposure applies
 * where the camera is.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import { HalfFloatType, Vector3, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import type { Floor } from '../../types/model';
import { cameraBridge } from '../cameras/cameraBridge';
import { texturesPending } from '../materials/textureLibrary';
import { lightingState } from './lightingStore';
import { createBake, disposeBake, ProbeBaker, showReflection, applyBake, type Bake } from './probeBaker';
import { roomAt } from './roomMap';
import { sceneSignature } from './sceneSignature';
import { ShadowKeeper } from './shadowKeeper';

/** The last bake of a view that was switched to "Fast": switching back shows it at once, and a new one replaces it later. */
const parked = new WeakMap<WebGLRenderer, { bake: Bake; layoutKey: string }>();

let compiling = false;

/** Compiles every material at once, in parallel, for the lights and probe grid the scene has now. */
async function compileOnce(gl: WebGLRenderer, scene: Scene, camera: Camera): Promise<void> {
  if (compiling) return;
  compiling = true;
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType }); // like the effects pipeline: linear output
  const before = gl.getRenderTarget();
  gl.setRenderTarget(target);
  const done = gl.compileAsync(scene, camera);
  gl.setRenderTarget(before);
  try {
    await done;
  } finally {
    target.dispose();
    compiling = false;
  }
}

const WATCH_EVERY = 0.12; // s between looks for changes
const SETTLE = 0.35; // s without changes before baking
const FADE = 6; // reflection cross-fade speed, 1/s

export function LightProbes({ floor, top, eaves }: { floor: Floor | undefined; top: number; /** set when rooms are open to the roof */ eaves?: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const run = useRef({
    programs: false,
    shown: null as Bake | null,
    baker: null as ProbeBaker | null,
    seen: { content: 0, view: 0, pool: 0 },
    bakedFor: null as string | null,
    sinceWatch: 1,
    sinceChange: 0,
    reflectionRoom: 0,
    reflectionFade: 0,
    lastEye: new Vector3(1e9, 0, 0),
  });
  const layoutKey = `${floor?.id}|${top}|${eaves}`;
  const layout = useRef(layoutKey);
  layout.current = layoutKey;
  const shadows = useRef(new ShadowKeeper());

  useEffect(() => {
    const r = run.current;
    lightingState.compiled = lightingState.firstLight = r.programs = false;
    gl.shadowMap.autoUpdate = false; // the scene is static between edits: shadows are redrawn on change
    gl.shadowMap.needsUpdate = true;
    const kept = parked.get(gl);
    parked.delete(gl);
    if (kept?.layoutKey === layout.current) {
      r.shown = kept.bake;
      scene.add(kept.bake.grid);
      applyBake(kept.bake);
      lightingState.rooms = kept.bake.settings;
      lightingState.snapExposure = true;
    } else if (kept) disposeBake(kept.bake);
    const keeper = shadows.current;
    return () => {
      keeper.release();
      gl.shadowMap.autoUpdate = true;
      cameraBridge.ready = lightingState.baked = false;
      if (r.baker) {
        r.baker.dispose();
        disposeBake(r.baker.bake);
      }
      if (r.shown && r.shown.settings.size) {
        r.shown.grid.removeFromParent();
        parked.set(gl, { bake: r.shown, layoutKey: layout.current });
      } else if (r.shown) disposeBake(r.shown);
      showReflection(undefined, null as never, 0);
      Object.assign(r, { baker: null, shown: null, bakedFor: null, reflectionRoom: 0 });
      lightingState.rooms = new Map(); // not cleared: they belong to the parked bake
    };
  }, [gl, scene]);

  /** Exposure and reflection follow the camera from room to room. */
  const followCamera = (eye: Vector3, dt: number) => {
    const r = run.current;
    const cut = r.lastEye.distanceTo(eye) > 1.5;
    r.lastEye.copy(eye);
    if (cut) lightingState.snapExposure = true;
    const indoors = r.shown && eye.y > r.shown.indoorY[0] && eye.y < r.shown.indoorY[1];
    const room = indoors ? roomAt(r.shown!.map, { x: eye.x, y: eye.z }) : 0;
    const target = lightingState.rooms.get(room) ?? lightingState.outdoors;
    if (target !== lightingState.target) {
      lightingState.target = target;
      lightingState.dirty = true;
    }
    if (!r.shown || !floor) return;
    if (room && room !== r.reflectionRoom) {
      r.reflectionFade = cut || !r.reflectionRoom ? 0 : r.reflectionFade - dt * FADE;
      if (r.reflectionFade <= 0) {
        r.reflectionRoom = room;
        r.reflectionFade = cut ? 1 : 0;
      }
      lightingState.dirty = true;
    } else if (r.reflectionFade < 1) {
      r.reflectionFade = Math.min(1, r.reflectionFade + dt * FADE);
      lightingState.dirty = true;
    }
    // Orbiting outside: show the reflection of the largest room.
    r.reflectionRoom ||= r.shown.reflections.keys().next().value ?? 0;
    showReflection(r.shown.reflections.get(r.reflectionRoom), floor, Math.max(0, r.reflectionFade));
  };

  const stop = () => {
    const r = run.current;
    if (!r.baker) return;
    r.baker.dispose();
    if (!r.shown && r.baker.usable) r.shown = r.baker.bake; // better than nothing until the next one
    else disposeBake(r.baker.bake);
    r.baker = null;
  };

  useFrame(({ camera }, dt) => {
    const r = run.current;
    followCamera(camera.position, dt);

    // 1. notice changes
    r.sinceWatch += dt;
    r.sinceChange += dt;
    if (gl.shadowMap.needsUpdate) shadows.current.redrawAll(scene);
    else shadows.current.release();
    if (lightingState.hold) return;
    if (r.sinceWatch > WATCH_EVERY) {
      r.sinceWatch = 0;
      const now = sceneSignature(scene);
      if (now.view !== r.seen.view) lightingState.dirty = true;
      if (now.pool !== r.seen.pool) {
        // other lamps are near now: only their shadows are new
        if (now.content === r.seen.content && !gl.shadowMap.needsUpdate) shadows.current.keepUnmoved(scene);
        gl.shadowMap.needsUpdate = lightingState.dirty = true;
      }
      if (now.content !== r.seen.content) {
        shadows.current.redrawAll(scene);
        gl.shadowMap.needsUpdate = true;
        r.sinceChange = 0;
        lightingState.baked = false;
        stop();
      }
      r.seen = now;
    }

    // 2. bake when settled
    const loading = texturesPending() || useProgress.getState().active || !lightingState.skyReady;
    const wanted = `${layoutKey}|${r.seen.content}|${scene.environment?.id}`;
    if (!r.baker && floor && r.bakedFor !== wanted && !loading && r.sinceChange > SETTLE && (!lightingState.compiled || !gl.shadowMap.needsUpdate)) {
      const bake = createBake(floor, top, eaves);
      r.bakedFor = wanted;
      if (bake) r.baker = new ProbeBaker(gl, scene, floor, bake, r.shown);
      else if (r.shown) {
        disposeBake(r.shown);
        r.shown = null;
        lightingState.rooms = new Map();
      }
      if (!r.programs) void compileOnce(gl, scene, camera).then(() => (r.programs = lightingState.dirty = true));
    }
    // Never draw without a probe grid while one is coming: that would compile every shader a second time.
    const gridComing = !r.shown && !r.baker && r.bakedFor !== wanted;
    lightingState.compiled = r.programs && (lightingState.firstLight || !gridComing);
    // Baking takes turns with walking about, or both would stutter.
    const wait = lightingState.moving && lightingState.firstLight && !lightingState.filming;
    if (r.baker && floor && lightingState.compiled && !gl.shadowMap.needsUpdate && !wait) {
      const first = !r.shown;
      if (r.baker.step(!first ? 10 : lightingState.firstLight ? 40 : 120)) {
        const { bake } = r.baker;
        r.baker.dispose();
        r.baker = null;
        if (r.shown) disposeBake(r.shown);
        r.shown = bake;
        bake.grid.visible = true;
        applyBake(bake);
        lightingState.rooms = bake.settings;
        if (first) lightingState.snapExposure = true;
        r.reflectionRoom = 0;
        lightingState.dirty = true;
      }
    }
    if (!lightingState.firstLight && lightingState.compiled && (r.shown || !r.baker || r.baker.usable)) lightingState.firstLight = lightingState.dirty = true;

    lightingState.baked = !loading && !r.baker && r.bakedFor === wanted && r.sinceChange > SETTLE;
  });

  return null;
}
