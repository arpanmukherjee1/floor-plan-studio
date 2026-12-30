import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { cameraBridge, type V3 } from '../../render3d/cameras/cameraBridge';
import { useCameraStore } from '../../render3d/cameras/cameraStore';
import { lightingState } from '../../render3d/lighting/lightingStore';
import { roomUniforms } from '../../render3d/lighting/roomShader';
import { sunState, type SunState } from '../../render3d/lighting/sunPosition';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import { groundOutlines } from '../../site/geometry/buildingOutline';
import { pointInPolygon } from '../../geometry/roomFaces';
import type { Film } from '../../types/model';
import { captionAt, filmClock, nextStatus, stopFilm, useFilmStore } from './filmStore';
import { between, filmLength, flight, shotAt, type Flight } from './path';
import { looksInside } from './shots';
import { StageScene } from './StageScene';
import { openRecorder, type FilmRecorder } from './video/recorder';

const READY_AFTER = 0.4; // s; the scene needs a few frames to notice what the film changed
const PATIENCE = 25; // s to wait for the light before starting anyway
const SHADOWS_EVERY = 0.12; // s, while playing
const HOUR_STEP = 0.02; // h, below which the sun is not moved
const LAMPS = 0.02; // light indoors that has nothing to do with the sky, in the units of skyLevel
const SAVE_HEIGHT = 1080;
export const FPS = 30;

type Controls = { enabled: boolean } | null;

/** Plays the film in filmStore: camera, sun, construction and services, frame by frame. */
export class FilmRunner {
  private film: Film | null = null;
  private flights: Flight[] = [];
  private stage: StageScene | null = null;
  private shot = -1;
  private waited = 0;
  private told = 0;
  private shadows = 0;
  private back: { position: V3; target: V3 } | null = null;
  private recorder: FilmRecorder | null = null;
  private opening = false;
  private fresh = false;
  private bakedAt = 12; // hour the light inside was worked out for
  private free = 0; // s since the light was last held
  private unsubscribe: () => void;

  constructor(private gl: WebGLRenderer, private scene: Scene, private camera: PerspectiveCamera) {
    this.unsubscribe = useFilmStore.subscribe((s, p) => {
      // called before the view changes, so this is where the person was
      if (s.status === 'preparing' && p.status === 'idle') this.back = cameraBridge.get?.() ?? null;
      if (s.status === 'idle' && p.status !== 'idle') this.end();
    });
  }

  dispose(): void {
    this.unsubscribe();
    this.end();
  }

  /** Before drawing. Returns the seconds that pass in the film, or null when none is playing. */
  step(delta: number, controls: Controls): number | null {
    const { status, playing } = useFilmStore.getState();
    if (status === 'idle' || !playing) return null;
    if (controls) controls.enabled = false;
    if (playing !== this.film) this.begin(playing);
    let dt = 0;
    if (status === 'preparing') {
      this.waited += delta;
      if (this.waited > READY_AFTER && (cameraBridge.ready || this.waited > PATIENCE)) useFilmStore.setState({ status: nextStatus() });
    } else if (status === 'playing') {
      dt = Math.min(delta, 0.1);
    } else if (status === 'saving') dt = this.nextSavedFrame(delta);
    filmClock.time += dt;
    const length = filmLength(playing);
    if (filmClock.time >= length - 1e-6) {
      if (status === 'saving') void this.finishSaving(playing);
      else if (status === 'playing') return stopFilm(), null;
      filmClock.time = length - 1e-4;
    }
    this.show(playing, status === 'saving', delta);
    this.told += delta;
    if (this.told > 0.2) {
      this.told = 0;
      if (useFilmStore.getState().time !== filmClock.time) useFilmStore.setState({ time: filmClock.time });
    }
    return dt;
  }

  /** After drawing: hand the picture to the video. */
  capture(): void {
    if (!this.fresh || !this.recorder || !this.film) return;
    this.fresh = false;
    this.recorder.add(this.gl.domElement, captionAt(this.film, filmClock.time));
  }

  private begin(film: Film): void {
    const { doc } = useProjectStore.getState();
    this.stage?.restore();
    this.film = film;
    this.flights = film.shots.map((s) => flight(s, doc.building));
    this.stage = new StageScene(this.scene, doc);
    this.shot = -1;
    this.waited = 0;
    lightingState.filming = true;
    lightingState.hold = false;
  }

  private show(film: Film, saving: boolean, delta: number): void {
    const { index, u } = shotAt(film, filmClock.time);
    const shot = film.shots[index];
    const waiting = useFilmStore.getState().status === 'preparing';
    if (index !== this.shot) {
      this.shot = index;
      useViewStore.getState().setVisibleSystems(shot.systems ?? []);
      this.lightStoreyAt(shot.camera[0].position);
    }
    const { position, target } = this.flights[index](u);
    this.camera.position.set(...position);
    this.camera.lookAt(...target);
    if (this.camera.fov !== shot.fov) {
      this.camera.fov = shot.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();

    this.setHour(shot.timeOfDay ? between(shot.timeOfDay, u) : null);
    // nights are all the same, so the light inside can settle then
    const changing = !!shot.timeOfDay && shot.timeOfDay[0] !== shot.timeOfDay[1] && !this.sun().night;
    const open = looksInside(shot);
    // the light is worked out for the finished building, and kept while the film takes it apart
    const staged = !waiting && (!!shot.build || open);
    lightingState.hold = !waiting && (staged || changing);
    const bare = staged && !!shot.build && this.stage!.beforeGarden(between(shot.build, u));
    if (bare !== useFilmStore.getState().bare) useFilmStore.setState({ bare });
    if (staged) this.stage!.apply(shot.build ? between(shot.build, u) : null, open, !!shot.systems?.length);
    else this.stage!.restore();
    this.dimInside(delta);
    if (saving && this.fresh) lightingState.dirty = true;
    this.shadows += delta;
    if ((staged || changing) && (saving ? this.fresh : this.shadows > SHADOWS_EVERY)) {
      this.shadows = 0;
      this.gl.shadowMap.needsUpdate = lightingState.dirty = true;
    }
  }

  /** The light inside is worked out for one storey: the one the camera is in. */
  private lightStoreyAt([x, y, z]: V3): void {
    const { building } = useProjectStore.getState().doc;
    if (!groundOutlines(building).some((o) => pointInPolygon({ x, y: z }, o))) return;
    const floor = building.floors.find((f) => y > f.elevation && y < f.elevation + f.height && f.rooms.length);
    const { activeFloorId, setActiveFloor } = useViewStore.getState();
    if (floor && getFloor({ building } as never, activeFloorId) !== floor) setActiveFloor(floor.id);
  }

  /** The sun as it is on screen. */
  private sun(hour = useFilmStore.getState().timeOfDay ?? useProjectStore.getState().doc.site.timeOfDay): SunState {
    const { northDeg, sky } = useProjectStore.getState().doc.site;
    return sunState(hour, northDeg, sky);
  }

  /** While the bake is held, daylight inside follows the sky; once there is a new one it is right as it is. */
  private dimInside(delta: number): void {
    this.free = lightingState.hold ? 0 : this.free + delta;
    const now = useFilmStore.getState().timeOfDay ?? useProjectStore.getState().doc.site.timeOfDay;
    if (this.free > 0.5 && lightingState.baked) this.bakedAt = now;
    roomUniforms.fpIndoorLevel.value = (this.sun(now).skyLevel + LAMPS) / (this.sun(this.bakedAt).skyLevel + LAMPS);
  }

  private setHour(hour: number | null): void {
    const { timeOfDay, set } = useFilmStore.getState();
    const own = useProjectStore.getState().doc.site.timeOfDay;
    const now = timeOfDay ?? own;
    if (lightingState.skyPending || Math.abs((hour ?? own) - now) < (hour === null ? 1e-9 : HOUR_STEP)) return;
    if (this.sun(hour ?? own).night && this.sun(now).night) return;
    lightingState.skyPending = useViewStore.getState().threeD.quality === 'realistic';
    set({ timeOfDay: hour });
  }

  /** While saving, time moves one video frame at a time, once the last one is in and the sky is right. */
  private nextSavedFrame(delta: number): number {
    if (!this.recorder) {
      if (!this.opening) void this.openRecorder();
      return 0;
    }
    if (this.recorder.realtime) {
      this.fresh = true;
      return Math.min(delta, 0.1);
    }
    if (lightingState.skyPending || this.recorder.busy()) return 0;
    this.fresh = true;
    return 1 / FPS;
  }

  private async openRecorder(): Promise<void> {
    this.opening = true;
    try {
      const { clientWidth, clientHeight } = this.gl.domElement;
      lightingState.outputHeight = SAVE_HEIGHT;
      const recorder = await openRecorder(clientWidth / clientHeight, SAVE_HEIGHT, FPS);
      if (this.film) this.recorder = recorder;
      else recorder.cancel();
    } catch (e) {
      this.fail(e);
    } finally {
      this.opening = false;
    }
  }

  private async finishSaving(film: Film): Promise<void> {
    const { recorder } = this;
    if (!recorder) return;
    this.recorder = null;
    this.fresh = false; // nothing left to draw
    this.opening = true; // no new one for the frames still to come
    try {
      const [{ downloadBlob, slug }, { blob, extension }] = await Promise.all([import('../../export/fileio'), recorder.finish()]);
      downloadBlob(`${slug(film.name)}.${extension}`, blob);
      stopFilm();
    } catch (e) {
      this.fail(e);
    } finally {
      this.opening = false;
    }
  }

  private fail(e: unknown): void {
    console.error('[film]', e);
    stopFilm();
    useFilmStore.setState({ problem: 'The video could not be saved. Chrome or Edge on a computer works best.' });
  }

  private end(): void {
    if (!this.film && !this.back) return;
    this.recorder?.cancel();
    this.recorder = null;
    this.fresh = false;
    this.stage?.restore();
    this.stage = this.film = null;
    lightingState.filming = lightingState.hold = false;
    lightingState.outputHeight = null;
    roomUniforms.fpIndoorLevel.value = 1;
    lightingState.dirty = lightingState.snapExposure = true;
    this.gl.shadowMap.needsUpdate = true;
    this.camera.fov = useCameraStore.getState().fov;
    this.camera.updateProjectionMatrix();
    const { back } = this;
    this.back = null;
    // the controls of the mode we return to mount first and pick their own start
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (useFilmStore.getState().status !== 'idle') return;
      const controls = cameraBridge.set && this.controls?.();
      if (controls) controls.enabled = true;
      if (back) cameraBridge.set?.(back.position, back.target);
    }));
  }

  /** The orbit controls on screen now. */
  controls: (() => Controls) | null = null;
}
