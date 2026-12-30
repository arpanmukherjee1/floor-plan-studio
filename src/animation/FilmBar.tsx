/** Over the 3D view: the film strip to make films with, and the screen while one plays. */
import { FilmScreen } from './films/FilmScreen';
import { FilmStrip } from './films/FilmStrip';
import { isRunning, useFilmStore } from './films/filmStore';

export function FilmBar() {
  const open = useFilmStore((s) => s.open);
  const running = useFilmStore((s) => isRunning(s.status));
  if (running) return <FilmScreen />;
  return open ? <FilmStrip /> : null;
}
