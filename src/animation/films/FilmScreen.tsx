import { useEffect, useRef, useState } from 'react';
import { Maximize, Minimize, Pause, Play, X } from 'lucide-react';
import { captionAt, filmClock, pauseFilm, seekFilm, stopFilm, useFilmStore } from './filmStore';
import { filmLength } from './path';

const HIDE_AFTER = 2500; // ms without moving the mouse

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const ROUND = 'flex size-9 items-center justify-center rounded-full text-white hover:bg-white/20';

/** While a film plays: caption, and controls that step aside. */
export function FilmScreen() {
  const { status, playing: film, time } = useFilmStore();
  const root = useRef<HTMLDivElement>(null);
  const [awake, setAwake] = useState(true);
  const [full, setFull] = useState(false);
  const length = film ? filmLength(film) : 1;
  const saving = status === 'saving';

  useEffect(() => {
    if (!awake || status !== 'playing') return;
    const t = setTimeout(() => setAwake(false), HIDE_AFTER);
    return () => clearTimeout(t);
  }, [awake, status, time]);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.closest('[data-testid=scene-3d]')?.requestFullscreen().catch(() => undefined);
  };
  useEffect(() => {
    const onFull = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFull);
    return () => {
      document.removeEventListener('fullscreenchange', onFull);
      if (document.fullscreenElement) void document.exitFullscreen();
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const act = { Escape: stopFilm, ' ': () => pauseFilm(), ArrowLeft: () => seekFilm(filmClock.time - 5), ArrowRight: () => seekFilm(filmClock.time + 5), f: toggleFull }[e.key];
      if (!act || (saving && e.key !== 'Escape')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setAwake(true);
      act();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [saving]);

  if (!film) return null;
  const controls = awake || status !== 'playing';
  return (
    <div
      ref={root}
      data-ui-overlay
      data-testid="film-screen"
      data-status={status}
      className={`absolute inset-0 z-20 ${controls ? '' : 'cursor-none'}`}
      onPointerMove={() => setAwake(true)}
      onClick={(e) => e.target === e.currentTarget && !saving && pauseFilm()}
    >
      {status !== 'preparing' && <Captions raised={controls} />}
      {status === 'preparing' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-neutral-950 text-white">
          <p className="text-2xl font-semibold">{film.name}</p>
          <p className="text-sm text-white/70">Setting up the light…</p>
          <button type="button" className="mt-4 rounded-md px-3 py-1.5 text-sm hover:bg-white/15" onClick={stopFilm}>Cancel</button>
        </div>
      )}
      {saving && (
        <div role="status" className="absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-neutral-900/85 px-4 py-2.5 text-sm text-white shadow-lg">
          <span data-testid="film-saving" className="tabular-nums">Saving video, {Math.round((time / length) * 100)}%</span>
          <span className="text-white/70 max-md:hidden">Keep this tab in front.</span>
          <button type="button" className="rounded-md px-2 py-1 hover:bg-white/15" onClick={stopFilm}>Cancel</button>
        </div>
      )}
      {(status === 'playing' || status === 'paused') && (
        <div className={`absolute inset-x-0 bottom-0 flex items-center gap-2 bg-linear-to-t from-black/70 to-transparent px-4 pb-3 pt-10 text-white transition-opacity duration-300 ${controls ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
          <button type="button" className={ROUND} data-testid="film-pause" aria-label={status === 'playing' ? 'Pause' : 'Play'} onClick={() => pauseFilm()}>
            {status === 'playing' ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <input
            type="range"
            aria-label="Position in the film"
            data-testid="film-seek"
            min={0}
            max={length}
            step={0.05}
            value={time}
            onChange={(e) => seekFilm(Number(e.target.value))}
            className="h-1 min-w-0 flex-1 accent-white"
          />
          <span className="text-xs tabular-nums">{clock(time)} / {clock(length)}</span>
          <button type="button" className={ROUND} aria-label={full ? 'Leave full screen' : 'Full screen'} onClick={toggleFull}>{full ? <Minimize size={17} /> : <Maximize size={17} />}</button>
          <button type="button" className={ROUND} data-testid="film-close" aria-label="Close the film" onClick={stopFilm}><X size={18} /></button>
        </div>
      )}
    </div>
  );
}

/** Follows the exact clock, because the store only hears about the time a few times a second. */
function Captions({ raised }: { raised: boolean }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const { playing } = useFilmStore.getState();
      const c = playing && captionAt(playing, filmClock.time);
      if (line.current) {
        if (c && line.current.textContent !== c.text) line.current.textContent = c.text;
        line.current.style.opacity = String(c ? c.opacity : 0);
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <p
      ref={line}
      data-testid="film-caption"
      className={`pointer-events-none absolute inset-x-[8%] text-balance text-center text-[clamp(18px,2.6vw,38px)] font-semibold leading-tight text-white transition-[bottom] duration-300 [text-shadow:0_1px_12px_rgb(0_0_0/.75)] ${raised ? 'bottom-20' : 'bottom-[8%]'}`}
    />
  );
}
