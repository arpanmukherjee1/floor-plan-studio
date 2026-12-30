import { newId } from '../../lib/id';
import { useProjectStore } from '../../state/projectStore';
import type { Film, FilmShot, Id } from '../../types/model';
import { useFilmStore } from './filmStore';
import { readyMade, type ReadyMadeId } from './readyMade';

/** Every change to the films of the project. All go through projectStore, so all can be undone. */

const films = (): Film[] => useProjectStore.getState().doc.films;
const put = (list: Film[]) => useProjectStore.getState().setFilms(list);

/** "Film", "Film 2", "Film 3": the first that is free. */
function freeName(name: string): string {
  const taken = new Set(films().map((f) => f.name));
  let out = name;
  for (let n = 2; taken.has(out); n++) out = `${name} ${n}`;
  return out;
}

export function addFilm(film: Film): Film {
  const named = { ...film, name: freeName(film.name) };
  put([...films(), named]);
  useFilmStore.getState().set({ chosen: named.id, shotId: null });
  return named;
}

export const addReadyMade = (id: ReadyMadeId): Film => addFilm(readyMade(id, useProjectStore.getState().doc));

export const patchFilm = (id: Id, patch: Partial<Omit<Film, 'id'>>): void => put(films().map((f) => (f.id === id ? { ...f, ...patch } : f)));

export function removeFilm(id: Id): void {
  put(films().filter((f) => f.id !== id));
  useFilmStore.getState().set({ chosen: films().at(-1)?.id ?? null, shotId: null });
}

const editShots = (filmId: Id, fn: (shots: FilmShot[]) => FilmShot[]): void => {
  const film = films().find((f) => f.id === filmId);
  if (film) patchFilm(filmId, { shots: fn(film.shots) });
};

/** Add a shot after another one (at the end when that is not there). */
export function addShot(filmId: Id, shot: Omit<FilmShot, 'id'>, after?: Id | null): Id {
  const id = newId();
  editShots(filmId, (shots) => {
    const at = shots.findIndex((s) => s.id === after);
    return at < 0 ? [...shots, { ...shot, id }] : [...shots.slice(0, at + 1), { ...shot, id }, ...shots.slice(at + 1)];
  });
  useFilmStore.getState().set({ shotId: id });
  return id;
}

export const patchShot = (filmId: Id, id: Id, patch: Partial<Omit<FilmShot, 'id'>>): void =>
  editShots(filmId, (shots) => shots.map((s) => (s.id === id ? { ...s, ...patch } : s)));

export const removeShot = (filmId: Id, id: Id): void => editShots(filmId, (shots) => shots.filter((s) => s.id !== id));

/** Put a shot at another place in the film. */
export const moveShot = (filmId: Id, id: Id, to: number): void =>
  editShots(filmId, (shots) => {
    const shot = shots.find((s) => s.id === id);
    if (!shot) return shots;
    const rest = shots.filter((s) => s !== shot);
    rest.splice(Math.max(0, Math.min(rest.length, to)), 0, shot);
    return rest;
  });
