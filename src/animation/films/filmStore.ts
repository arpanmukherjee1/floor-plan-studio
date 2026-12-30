import { create } from 'zustand';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore, type View3D } from '../../state/viewStore';
import type { Film, Id, ServiceSystem } from '../../types/model';
import { filmLength, shotAt } from './path';

/**
 * What is playing. FilmRunner reads this inside the 3D canvas and moves camera, sun and building; nothing here
 * touches the document. No three.js: panels and assistant tools use it too.
 */

/** preparing: waiting for the 3D view and its light · playing · paused · saving: frame by frame into a video */
export type FilmStatus = 'idle' | 'preparing' | 'playing' | 'paused' | 'saving';

interface FilmStore {
  /** The film strip is open. */
  open: boolean;
  /** Film chosen in the strip. */
  chosen: Id | null;
  /** Shot chosen in the strip. */
  shotId: Id | null;

  status: FilmStatus;
  playing: Film | null;
  /** Position for the controls, updated a few times a second. The exact one is `filmClock.time`. */
  time: number;
  /** Hour the sun is held at, over the project's own. */
  timeOfDay: number | null;
  /** The garden is still to come: plain ground, without holes for pools. */
  bare: boolean;
  /** Something that went wrong, for the person. */
  problem: string | null;
  set: (patch: Partial<Omit<FilmStore, 'set'>>) => void;
}

export const useFilmStore = create<FilmStore>()((set) => ({
  open: false, chosen: null, shotId: null, status: 'idle', playing: null, time: 0, timeOfDay: null, bare: false, problem: null,
  set: (patch) => set(patch),
}));

export const filmClock = { time: 0 };

export const isRunning = (s: FilmStatus): boolean => s !== 'idle';

interface Before {
  threeD: View3D;
  activeFloorId: Id | null;
  systems: ServiceSystem[];
}
let before: Before | null = null;

/** Play a film from `from` seconds. Opens the 3D view when it is not on screen. */
export function playFilm(film: Film, { from = 0, save = false }: { from?: number; save?: boolean } = {}): void {
  if (!film.shots.length) throw new Error('This film has no shots yet');
  const view = useViewStore.getState();
  if (view.mode !== 'walkthrough') view.setMode('walkthrough');
  if (!before) before = { threeD: view.threeD, activeFloorId: view.activeFloorId, systems: view.visibleSystems };
  useSelectionStore.getState().clearSelection();
  useSelectionStore.getState().setTool('select');
  // everything the film may show; shots that look in from above take the roof off themselves
  useViewStore.setState((s) => ({ threeD: { ...s.threeD, cameraMode: 'orbit', render: 'live', editing: false, showAllFloors: true, showRoof: true } }));
  filmClock.time = Math.min(from, Math.max(0, filmLength(film) - 0.01));
  useFilmStore.setState({ playing: film, status: 'preparing', time: filmClock.time, problem: null });
  wantSave = save;
}

let wantSave = false;
/** The runner asks once the scene is ready. */
export const nextStatus = (): FilmStatus => (wantSave ? 'saving' : 'playing');

export function stopFilm(): void {
  if (!isRunning(useFilmStore.getState().status)) return;
  useFilmStore.setState({ status: 'idle', playing: null, timeOfDay: null, bare: false, time: 0 });
  if (!before) return;
  const { threeD, activeFloorId, systems } = before;
  before = null;
  const floors = useProjectStore.getState().doc.building.floors;
  useViewStore.setState((s) => ({ threeD, visibleSystems: systems, activeFloorId: floors.some((f) => f.id === activeFloorId) ? activeFloorId : s.activeFloorId }));
}

export function pauseFilm(on?: boolean): void {
  const { status, set } = useFilmStore.getState();
  if (status === 'playing' && on !== false) set({ status: 'paused' });
  else if (status === 'paused' && on !== true) set({ status: 'playing' });
}

export function seekFilm(time: number): void {
  const { playing, set } = useFilmStore.getState();
  if (!playing) return;
  filmClock.time = Math.min(Math.max(0, time), Math.max(0, filmLength(playing) - 0.01));
  set({ time: filmClock.time });
}

/** Caption on screen at a moment, with how visible it is. */
export function captionAt(film: Film, time: number): { text: string; opacity: number } | null {
  const { index, start } = shotAt(film, time);
  const shot = film.shots[index];
  if (!shot?.caption) return null;
  const t = time - start;
  // the same caption on the next or previous shot stays up across the cut
  const same = (i: number) => film.shots[i]?.caption === shot.caption;
  const fadeIn = same(index - 1) ? 1 : t / 0.5;
  const fadeOut = same(index + 1) ? 1 : (shot.duration - t) / 0.5;
  return { text: shot.caption, opacity: Math.min(1, Math.max(0, Math.min(fadeIn, fadeOut))) };
}

// Leaving the 3D view, or opening another project, ends the film.
useViewStore.subscribe((s, p) => {
  if (s.mode !== p.mode && s.mode !== 'walkthrough') stopFilm();
});
useProjectStore.subscribe((s, p) => {
  if (s.meta.id !== p.meta.id) {
    before = null;
    useFilmStore.setState({ status: 'idle', playing: null, timeOfDay: null, bare: false, chosen: null, shotId: null, open: false });
  }
});
