/** Inside the 3D canvas: runs object animations and plays films. The only place where things move by themselves. */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { lightingState } from '../render3d/lighting/lightingStore';
import { useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import { registerDebug } from '../testbridge/debugApi';
import { filmClock, playFilm, seekFilm, stopFilm, useFilmStore } from './films/filmStore';
import { FilmRunner } from './films/FilmRunner';
import { readyMade } from './films/readyMade';
import { listenForClicks } from './objects/clicks';
import { movers } from './objects/movers';

const BEFORE_DRAWING = 0.5; // after the controls and the light (0), before FrameLoop (1)
const AFTER_DRAWING = 2;
const SHADOWS_EVERY = 0.06; // s

const lessMotion = typeof window === 'undefined' ? null : window.matchMedia('(prefers-reduced-motion: reduce)');

export function AnimationDriver() {
  const { gl, scene, events, get } = useThree();
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const films = useRef<FilmRunner | null>(null);
  const shadows = useRef({ due: false, since: 0 });

  useEffect(() => {
    const runner = new FilmRunner(gl, scene, camera);
    runner.controls = () => get().controls as unknown as { enabled: boolean } | null;
    films.current = runner;
    return () => {
      films.current = null;
      runner.dispose();
    };
  }, [gl, scene, camera, get]);

  useEffect(() => listenForClicks(gl.domElement, (events.connected as HTMLElement | undefined) ?? gl.domElement, scene, camera), [gl, events, scene, camera]);

  useEffect(() => {
    registerDebug('film', () => ({ ...useFilmStore.getState(), time: filmClock.time }));
    registerDebug('playFilm', (film, options) => playFilm(film as never, options as never));
    registerDebug('seekFilm', (t) => {
      useFilmStore.getState().set({ status: 'paused' });
      seekFilm(Number(t));
    });
    registerDebug('readyMadeFilm', (id) => readyMade(id as never, useProjectStore.getState().doc));
    registerDebug('stopFilm', stopFilm);
    registerDebug('skyPending', () => lightingState.skyPending);
    registerDebug('partMatrix', (id) => {
      let found: number[] | null = null;
      scene.traverse((o) => void (o.userData.partId === id && (found = o.matrixWorld.toArray())));
      return found;
    });
    registerDebug('hiddenObjects', () => {
      let n = 0;
      scene.traverse((o) => void (!o.visible && (o.userData.ref || o.userData.stage) && n++));
      return n;
    });
  }, [scene]);

  useFrame(({ controls }, delta) => {
    const inFilm = films.current?.step(delta, controls as unknown as { enabled: boolean } | null) ?? null;
    const { render, cameraMode } = useViewStore.getState().threeD;
    // a photo is a still: everything stops where it is
    const now = { dt: render === 'photo' ? 0 : (inFilm ?? Math.min(delta, 0.1)), camera, visiting: inFilm !== null || cameraMode === 'firstPerson', calm: !!lessMotion?.matches };
    let moved = false;
    for (const m of movers) if (m.advance(now)) moved = true;
    const s = shadows.current;
    s.since += delta;
    if (moved) lightingState.dirty = s.due = true;
    // The light bake waits for fresh shadows, so leave them alone until it is done.
    if (s.due && (lightingState.baked || lightingState.hold) && s.since > SHADOWS_EVERY) {
      gl.shadowMap.needsUpdate = lightingState.dirty = true;
      s.due = false;
      s.since = 0;
    }
  }, BEFORE_DRAWING);

  useFrame(() => films.current?.capture(), AFTER_DRAWING);
  return null;
}
