import { useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, ChevronDown, Copy, Download, Hammer, Play, Plus, Sun, Trash2, Waypoints, X } from 'lucide-react';
import { Button, IconButton, NumberField, TextField, ToggleField } from '../../components/ui';
import { cameraBridge } from '../../render3d/cameras/cameraBridge';
import { useCameraStore } from '../../render3d/cameras/cameraStore';
import { newId } from '../../lib/id';
import { useProjectStore } from '../../state/projectStore';
import type { Film, FilmShot, Id } from '../../types/model';
import { addFilm, addReadyMade, addShot, moveShot, patchFilm, patchShot, removeFilm, removeShot } from './filmActions';
import { playFilm, useFilmStore } from './filmStore';
import { filmLength } from './path';
import { missingFor, READY_MADE, systemsIn } from './readyMade';
import { SYSTEM_LABELS } from './systems';

const FIELD = 'h-8 rounded-md border border-transparent bg-field px-2 text-[13px] outline-none hover:border-line focus:border-accent focus:bg-panel';
const VIEW_SECONDS = 5;

/** Films of the project and the shots of the chosen one, below the 3D view. */
export function FilmStrip() {
  const doc = useProjectStore((s) => s.doc);
  const { chosen, shotId, problem, set } = useFilmStore();
  const film = doc.films.find((f) => f.id === chosen) ?? doc.films[0];
  const shot = film?.shots.find((s) => s.id === shotId);

  return (
    <section data-ui-overlay data-testid="film-strip" aria-label="Films" className="absolute inset-x-3 bottom-3 z-10 max-h-[60%] overflow-y-auto rounded-lg border border-line bg-panel shadow-lg">
      <header className="flex flex-wrap items-center gap-1.5 border-b border-line p-2">
        {film && <FilmName film={film} films={doc.films} />}
        <NewFilm />
        <span className="mr-auto" />
        {film && (
          <>
            <Button variant="primary" data-testid="film-play" disabled={!film.shots.length} onClick={() => playFilm(film)}><Play size={14} /> Play</Button>
            <Button data-testid="film-save" disabled={!film.shots.length} onClick={() => playFilm(film, { save: true })}><Download size={14} /> Save video</Button>
            <IconButton label="Delete this film" data-testid="film-delete" onClick={() => removeFilm(film.id)}><Trash2 size={15} /></IconButton>
          </>
        )}
        <IconButton label="Close" onClick={() => set({ open: false })}><X size={16} /></IconButton>
      </header>
      {problem && <p role="alert" className="border-b border-line px-3 py-2 text-red-600 dark:text-red-400">{problem}</p>}
      {film ? (
        <>
          <Shots film={film} shotId={shotId} />
          {shot && <ShotEditor key={shot.id} film={film} shot={shot} />}
        </>
      ) : (
        <Starters />
      )}
    </section>
  );
}

function FilmName({ film, films }: { film: Film; films: Film[] }) {
  return (
    <span className="flex items-center">
      <input
        key={film.id + film.name}
        aria-label="Name of the film"
        data-testid="film-name"
        defaultValue={film.name}
        onBlur={(e) => e.target.value.trim() && e.target.value !== film.name && patchFilm(film.id, { name: e.target.value.trim() })}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className={`${FIELD} w-40 font-medium`}
      />
      {films.length > 1 && (
        <span className="relative">
          <ChevronDown size={14} className="pointer-events-none absolute right-1.5 top-2 text-muted" />
          <select
            aria-label="Choose a film"
            data-testid="film-choose"
            value={film.id}
            onChange={(e) => useFilmStore.getState().set({ chosen: e.target.value, shotId: null })}
            className="h-8 w-7 cursor-pointer appearance-none rounded-md bg-transparent text-transparent hover:bg-hover"
          >
            {films.map((f) => <option key={f.id} value={f.id} className="bg-panel text-ink">{f.name}</option>)}
          </select>
        </span>
      )}
    </span>
  );
}

function useMakers() {
  const doc = useProjectStore((s) => s.doc);
  return READY_MADE.map((r) => ({ ...r, missing: missingFor(r.id, doc) }));
}

function make(id: (typeof READY_MADE)[number]['id']): void {
  try {
    addReadyMade(id);
    useFilmStore.getState().set({ problem: null });
  } catch (e) {
    useFilmStore.getState().set({ problem: (e as Error).message });
  }
}

const makeEmpty = () => addFilm({ id: newId(), name: 'My film', shots: [] });

function NewFilm() {
  const [open, setOpen] = useState(false);
  const makers = useMakers();
  const films = useProjectStore((s) => s.doc.films.length);
  if (!films) return <h2 className="px-1 font-semibold">Films</h2>;
  const row = 'block w-full rounded-md px-2.5 py-1.5 text-left hover:bg-hover disabled:opacity-45';
  return (
    <>
      <Button data-testid="film-new" aria-expanded={open} onClick={() => setOpen(!open)}><Plus size={14} /> New film</Button>
      {open && (
        <div className="order-last w-full">
          <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-5">
            {makers.map((m) => (
              <button key={m.id} type="button" data-testid={`film-make-${m.id}`} disabled={!!m.missing} className={row} onClick={() => { setOpen(false); make(m.id); }}>
                <span className="block font-medium">{m.name}</span>
                <span className="block text-xs text-muted">{m.missing ?? m.hint}</span>
              </button>
            ))}
            <button type="button" data-testid="film-make-empty" className={row} onClick={() => { setOpen(false); makeEmpty(); }}>
              <span className="block font-medium">Empty film</span>
              <span className="block text-xs text-muted">Add your own views</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** Nothing yet: offer the ready-made films at once. */
function Starters() {
  const makers = useMakers();
  return (
    <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-5">
      {makers.map((m) => (
        <button key={m.id} type="button" data-testid={`film-make-${m.id}`} disabled={!!m.missing} onClick={() => make(m.id)} className="rounded-md border border-line p-2.5 text-left hover:border-accent disabled:pointer-events-none disabled:opacity-50">
          <span className="block font-medium">{m.name}</span>
          <span className="block text-xs text-muted">{m.missing ?? m.hint}</span>
        </button>
      ))}
      <button type="button" data-testid="film-make-empty" onClick={makeEmpty} className="rounded-md border border-line p-2.5 text-left hover:border-accent">
        <span className="block font-medium">Empty film</span>
        <span className="block text-xs text-muted">Add your own views</span>
      </button>
    </div>
  );
}

const viewNow = () => {
  const at = cameraBridge.get?.();
  return at && { position: at.position, target: at.target };
};

function Shots({ film, shotId }: { film: Film; shotId: Id | null }) {
  const [dragging, setDragging] = useState<Id | null>(null);
  const choose = (shot: FilmShot) => {
    const same = shot.id === shotId;
    useFilmStore.getState().set({ shotId: same ? null : shot.id });
    if (!same) cameraBridge.set?.(shot.camera[0].position, shot.camera[0].target);
  };
  const addView = () => {
    const at = viewNow();
    if (at) addShot(film.id, { duration: VIEW_SECONDS, camera: [at], fov: useCameraStore.getState().fov }, shotId);
  };
  return (
    <div className="flex items-stretch gap-1.5 overflow-x-auto p-2">
      <ol data-testid="film-shots" className="flex gap-1.5">
        {film.shots.map((s, i) => (
          <li
            key={s.id}
            draggable
            onDragStart={() => setDragging(s.id)}
            onDragOver={(e) => dragging && e.preventDefault()}
            onDrop={() => dragging && dragging !== s.id && moveShot(film.id, dragging, i)}
            onDragEnd={() => setDragging(null)}
            // wider means longer, like on any film timeline
            style={{ width: Math.max(96, Math.min(260, s.duration * 17)) }}
            className="shrink-0"
          >
            <button
              type="button"
              data-testid="film-shot"
              aria-pressed={s.id === shotId}
              onClick={() => choose(s)}
              className={`flex h-14 w-full flex-col justify-between rounded-md border px-2 py-1.5 text-left ${s.id === shotId ? 'border-accent bg-accent-soft text-accent-ink' : 'border-line bg-field hover:bg-hover'}`}
            >
              <span className="w-full truncate font-medium">{s.caption || `View ${i + 1}`}</span>
              <span className="flex w-full items-center gap-1.5 text-xs text-muted">
                <span className="tabular-nums">{s.duration} s</span>
                {s.camera.length > 1 && <Waypoints size={12} aria-label="Moves" />}
                {s.timeOfDay && <Sun size={12} aria-label="Time of day" />}
                {s.build && <Hammer size={12} aria-label="Construction" />}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <button type="button" data-testid="film-add-view" onClick={addView} className="flex h-14 shrink-0 items-center gap-1.5 rounded-md border border-dashed border-line px-3 font-medium hover:border-accent">
        <Camera size={14} /> Add this view
      </button>
      <span className="ml-auto self-center whitespace-nowrap pl-2 text-xs tabular-nums text-muted">{Math.round(filmLength(film))} s</span>
    </div>
  );
}

function ShotEditor({ film, shot }: { film: Film; shot: FilmShot }) {
  const doc = useProjectStore((s) => s.doc);
  const change = (patch: Partial<FilmShot>) => patchShot(film.id, shot.id, patch);
  const at = film.shots.indexOf(shot);
  const systems = systemsIn(doc);
  const addPoint = () => {
    const now = viewNow();
    if (now) change({ camera: [...shot.camera, now] });
  };
  const startHere = () => {
    const now = viewNow();
    if (now) change({ camera: [now] });
  };
  const [t0, t1] = shot.timeOfDay ?? [0, 0];
  const [b0, b1] = shot.build ?? [0, 1];
  return (
    <div data-testid="film-shot-editor" className="flex flex-wrap items-start gap-x-6 gap-y-2 border-t border-line p-2.5">
      <div className="space-y-1">
        <TextField label="Caption" value={shot.caption ?? ''} testid="shot-caption" onChange={(caption) => change({ caption: caption || undefined })} />
        <NumberField label="Length" value={shot.duration} suffix="s" min={0.5} max={120} step={0.5} testid="shot-duration" onChange={(duration) => change({ duration })} />
      </div>
      <div className="space-y-1">
        <p className="flex min-h-7 items-center gap-3">
          <span className="text-muted">Camera</span>
          <span>{shot.camera.length === 1 ? 'Stands still' : `Moves past ${shot.camera.length} points`}</span>
        </p>
        <div className="flex gap-1.5">
          <Button className="!h-7 !px-2" data-testid="shot-add-point" onClick={addPoint}>Move on to this view</Button>
          <Button className="!h-7 !px-2" data-testid="shot-reset" onClick={startHere}>Start again here</Button>
        </div>
      </div>
      <div className="space-y-1">
        <ToggleField label="Set the time of day" checked={!!shot.timeOfDay} testid="shot-time" onChange={(on) => change({ timeOfDay: on ? [doc.site.timeOfDay, Math.min(24, doc.site.timeOfDay + 3)] : undefined })} />
        {shot.timeOfDay && <Pair from={t0} to={t1} suffix="h" max={24} step={0.5} onChange={(timeOfDay) => change({ timeOfDay })} />}
      </div>
      <div className="space-y-1">
        <ToggleField label="Show it being built" checked={!!shot.build} testid="shot-build" onChange={(on) => change({ build: on ? [0, 1] : undefined })} />
        {shot.build && <Pair from={b0 * 100} to={b1 * 100} suffix="%" max={100} step={5} onChange={([a, b]) => change({ build: [a / 100, b / 100] })} />}
      </div>
      {systems.length > 0 && (
        <fieldset className="max-w-80">
          <legend className="flex min-h-7 items-center text-muted">Show through the walls</legend>
          <div className="flex flex-wrap gap-1">
            {systems.map((s) => {
              const on = !!shot.systems?.includes(s);
              const next = systems.filter((x) => (x === s ? !on : shot.systems?.includes(x)));
              return (
                <button key={s} type="button" aria-pressed={on} onClick={() => change({ systems: next.length ? next : undefined })} className={`h-6 rounded-full border px-2 text-xs ${on ? 'border-accent bg-accent-soft text-accent-ink' : 'border-line hover:bg-hover'}`}>
                  {SYSTEM_LABELS[s]}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className="ml-auto flex">
        <IconButton label="Earlier" data-testid="shot-earlier" disabled={at === 0} onClick={() => moveShot(film.id, shot.id, at - 1)}><ArrowLeft size={15} /></IconButton>
        <IconButton label="Later" data-testid="shot-later" disabled={at === film.shots.length - 1} onClick={() => moveShot(film.id, shot.id, at + 1)}><ArrowRight size={15} /></IconButton>
        <IconButton label="Play from here" onClick={() => playFilm(film, { from: film.shots.slice(0, at).reduce((s, x) => s + x.duration, 0) })}><Play size={15} /></IconButton>
        <IconButton label="Duplicate" onClick={() => addShot(film.id, shot, shot.id)}><Copy size={15} /></IconButton>
        <IconButton label="Delete" data-testid="shot-delete" onClick={() => removeShot(film.id, shot.id)}><Trash2 size={15} /></IconButton>
      </div>
    </div>
  );
}

function Pair({ from, to, suffix, max, step, onChange }: { from: number; to: number; suffix: string; max: number; step: number; onChange: (v: [number, number]) => void }) {
  return (
    <>
      <NumberField label="From" value={from} suffix={suffix} min={0} max={max} step={step} onChange={(v) => onChange([v, to])} />
      <NumberField label="To" value={to} suffix={suffix} min={0} max={max} step={step} onChange={(v) => onChange([from, v])} />
    </>
  );
}
