/**
 * Keeps the baked indirect light in step with the scene: watches for changes, redraws shadow maps at once,
 * rebakes when things settle, and hands the finished bake to the shaders. Also decides which exposure applies
 * where the camera is.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import { Vector3, type WebGLRenderer } from 'three';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { Floor } from '../../types/model';
import { cameraBridge } from '../cameras/cameraBridge';
import { workWhileIdle } from '../idleWork';
import { itemsPending } from '../items/prepareItems';
import { texturesPending } from '../materials/textureLibrary';
import { compileMaterials, drawShadows, textureUploads } from './gettingReady';
import { lightingState } from './lightingStore';
import { createBake, disposeBake, ProbeBaker, showReflection, applyBake, type Bake } from './probeBaker';
import { roomAt } from './roomMap';
import { sceneSignature } from './sceneSignature';
import { ShadowKeeper } from './shadowKeeper';

/** The last bake of a view that was switched to "Fast": switching back shows it at once. A new one replaces it later, if anything changed. */
const parked = new WeakMap<WebGLRenderer, { bake: Bake; layoutKey: string; inputs: unknown[] | null }>();

/** Everything the bake depends on, for telling whether a parked one still fits. */
function bakeInputs(layoutKey: string): unknown[] {
  const { building, site, materials, customObjects } = useProjectStore.getState().doc;
  const { activeFloorId, threeD } = useViewStore.getState();
  return [building, site, materials, customObjects, activeFloorId, threeD.showAllFloors, threeD.showRoof, threeD.cameraMode === 'firstPerson', layoutKey];
}
const same = (a: unknown[], b: unknown[]) => a.every((v, i) => v === b[i]);

const WATCH_EVERY = 0.12; // s between looks for changes
const SETTLE = 0.35; // s without changes before baking
const SPARE = 12; // ms per frame for getting things ready while the shaders are compiled
const REST = 1; // s without movement before idle work goes on
const FADE = 6; // reflection cross-fade speed, 1/s

export function LightProbes({ floor, top, eaves }: { floor: Floor | undefined; top: number; /** set when rooms are open to the roof */ eaves?: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const run = useRef({
    /** Grid of the coming bake, made ahead for the shaders. */
    early: null as { bake: Bake; floor: Floor; layoutKey: string } | null,
    /** Whether the shaders are ready, and for what they have been asked for: first for what is there with the sky, then for all. */
    programs: false,
    asked: null as 'some' | 'all' | null,
    shown: null as Bake | null,
    baker: null as ProbeBaker | null,
    seen: { content: 0, view: 0, pool: 0 },
    bakedFor: null as string | null,
    /** What the bake on screen was made from. Null while that is unknown, as during a film. */
    inputs: null as unknown[] | null,
    /** The same for a bake from before the switch to "Fast", until it is found to fit or not. */
    parkedInputs: null as unknown[] | null,
    uploads: null as (() => boolean) | null,
    restedFor: 0,
    /** The coming redraw of shadows is for lamps that moved. It may take a few frames until there is room to draw. */
    onlyLamps: false,
    sinceWatch: 1,
    sinceChange: 0,
    reflectionRoom: 0,
    reflectionFade: 0,
    lastEye: new Vector3(1e9, 0, 0),
    mounted: new AbortController(),
  });
  const layoutKey = `${floor?.id}|${top}|${eaves}`;
  const layout = useRef(layoutKey);
  layout.current = layoutKey;
  const shadows = useRef(new ShadowKeeper());

  useEffect(() => {
    const r = run.current;
    lightingState.compiled = lightingState.firstLight = r.programs = false;
    r.asked = null;
    r.mounted = new AbortController();
    gl.shadowMap.autoUpdate = false; // the scene is static between edits: shadows are redrawn on change
    gl.shadowMap.needsUpdate = true;
    const kept = parked.get(gl);
    parked.delete(gl);
    if (kept?.layoutKey === layout.current) {
      r.shown = kept.bake;
      r.parkedInputs = kept.inputs;
      scene.add(kept.bake.grid);
      applyBake(kept.bake);
      lightingState.rooms = kept.bake.settings;
      lightingState.snapExposure = true;
    } else if (kept) disposeBake(kept.bake);
    const keeper = shadows.current;
    return () => {
      r.mounted.abort();
      keeper.release();
      gl.shadowMap.autoUpdate = true;
      cameraBridge.ready = lightingState.baked = false;
      if (r.baker) {
        r.baker.dispose();
        disposeBake(r.baker.bake);
      }
      if (r.early) disposeBake(r.early.bake);
      if (r.shown && r.shown.settings.size) {
        r.shown.grid.removeFromParent();
        parked.set(gl, { bake: r.shown, layoutKey: layout.current, inputs: r.inputs });
      } else if (r.shown) disposeBake(r.shown);
      showReflection(undefined, null as never, 0);
      Object.assign(r, { baker: null, shown: null, bakedFor: null, early: null, inputs: null, parkedInputs: null, uploads: null, reflectionRoom: 0 });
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
    if (!gl.shadowMap.needsUpdate) {
      shadows.current.release();
      r.onlyLamps = false;
    } else if (!r.onlyLamps) shadows.current.redrawAll(scene);
    if (lightingState.hold) {
      r.inputs = null;
      return;
    }
    if (r.sinceWatch > WATCH_EVERY) {
      r.sinceWatch = 0;
      if (!lightingState.compiled) scene.updateMatrixWorld(); // nothing has been drawn yet, which would do it
      const now = sceneSignature(scene);
      if (now.view !== r.seen.view) lightingState.dirty = true;
      if (now.pool !== r.seen.pool) {
        // other lamps are near now: only their shadows are new
        r.onlyLamps = now.content === r.seen.content && !gl.shadowMap.needsUpdate;
        if (r.onlyLamps) shadows.current.keepUnmoved(scene);
        else shadows.current.redrawAll(scene);
        gl.shadowMap.needsUpdate = lightingState.dirty = true;
      }
      if (now.content !== r.seen.content) {
        shadows.current.redrawAll(scene);
        r.onlyLamps = false;
        gl.shadowMap.needsUpdate = true;
        r.sinceChange = 0;
        lightingState.baked = false;
        stop();
      }
      r.seen = now;
    }

    // 2. shaders need the sky but no textures or models: compiling takes longest, so it starts while those load
    if (!r.asked && lightingState.skyReady && floor) {
      r.asked = 'some';
      if (gl.shadowMap.needsUpdate) drawShadows(gl, scene); // has a few small shaders of its own, which would queue behind the others
      gl.shadowMap.needsUpdate = true;
      const bake = r.shown ? null : createBake(floor, top, eaves); // a grid decides about every shader
      if (bake) {
        bake.grid.prepare();
        scene.add(bake.grid);
        r.early = { bake, floor, layoutKey };
      }
      compileMaterials(gl, scene, camera).catch((e: unknown) => console.warn('[light]', e));
      bake?.grid.removeFromParent();
    }

    // 3. bake when settled
    const loading = itemsPending() || texturesPending() || useProgress.getState().active || !lightingState.skyReady;
    const wanted = `${layoutKey}|${r.seen.content}|${scene.environment?.id}`;
    if (!r.baker && floor && r.bakedFor !== wanted && !loading && r.sinceChange > SETTLE && (!lightingState.compiled || !gl.shadowMap.needsUpdate)) {
      const fits = r.shown && r.parkedInputs && !lightingState.filming && same(r.parkedInputs, bakeInputs(layoutKey));
      r.parkedInputs = null;
      const { early } = r;
      const usable = !fits && early?.floor === floor && early.layoutKey === layoutKey;
      const bake = fits ? null : usable ? early!.bake : createBake(floor, top, eaves);
      if (early && !usable) disposeBake(early.bake);
      r.early = null;
      r.bakedFor = wanted;
      if (bake) r.baker = new ProbeBaker(gl, scene, floor, bake, r.shown);
      else if (r.shown && !fits) {
        disposeBake(r.shown);
        r.shown = null;
        lightingState.rooms = new Map();
      }
      if (r.asked !== 'all') {
        r.asked = 'all';
        r.uploads = textureUploads(gl, scene);
        const { signal } = r.mounted;
        const done = () => void (signal.aborted || (r.programs = lightingState.dirty = true));
        compileMaterials(gl, scene, camera).then(done, done);
      }
    }
    // Never draw without a probe grid while one is coming: that would compile every shader a second time.
    const gridComing = !r.shown && !r.baker && r.bakedFor !== wanted;
    lightingState.compiled = r.programs && (lightingState.firstLight || !gridComing);
    if (r.bakedFor && !r.programs) {
      // The shaders are compiled elsewhere: time for what would hold up the first picture, the bake and the first click.
      const until = performance.now() + SPARE;
      if (!r.baker || r.baker.prepare(until)) {
        while (r.uploads && performance.now() < until) if (!r.uploads()) r.uploads = null;
        if (!r.uploads && gl.shadowMap.needsUpdate) drawShadows(gl, scene);
        else workWhileIdle(until);
      }
    }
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
    if (lightingState.baked) r.inputs = lightingState.filming ? null : bakeInputs(layoutKey);
    r.restedFor = lightingState.moving ? 0 : r.restedFor + dt;
    if (lightingState.baked && r.restedFor > REST) workWhileIdle(performance.now() + 1);
  });

  return null;
}
