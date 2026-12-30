import { useRef } from 'react';
import { Pause, Play, Square, Trash2 } from 'lucide-react';
import { endPreview, usePreviewStore } from '../../animation/objects/previewStore';
import { targetName } from '../../animation/objects/targets';
import { sampleTrack } from '../../animation/objects/timing';
import type { AnimationTrack, CustomObject, Easing, ObjectAnimation } from '../../types/model';
import { setAnimation } from '../state/objectActions';
import { historyGroup, IconButton, NumberField, SelectField, useLengthUnit } from './controls';

const DEG = 180 / Math.PI;
const CHANNELS = { move: 'moves', turn: 'turns', size: 'grows' };
const DIRECTIONS = { move: { x: 'right', y: 'up', z: 'to the front' }, turn: { x: 'over', y: 'round', z: 'sideways' }, size: { x: 'wide', y: 'high', z: 'deep' } };
const LABEL = 'w-44 shrink-0 truncate px-2.5 text-left';

/** Below the studio view: every movement on a line, with its keys. Drag a key to change when, choose it to change how far. */
export function MovementTimeline({ object, animation }: { object: CustomObject; animation: ObjectAnimation }) {
  const { playing, time, trackId, key, set } = usePreviewStore();
  const { duration, tracks } = animation;
  const track = tracks.find((t) => t.id === trackId);
  const lanes = useRef<HTMLDivElement>(null);
  const patch = (id: string, change: Partial<AnimationTrack>) => setAnimation({ ...animation, tracks: tracks.map((t) => (t.id === id ? { ...t, ...change } : t)) });

  const timeAt = (clientX: number) => {
    const r = lanes.current!.getBoundingClientRect();
    return Math.min(duration, Math.max(0, ((clientX - r.left) / r.width) * duration));
  };
  /** Follow the pointer until it is let go. */
  const drag = (e: React.PointerEvent<HTMLElement>, move: (t: number) => void, done?: () => void) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const onMove = (m: PointerEvent) => move(timeAt(m.clientX));
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      done?.();
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  };
  const scrub = (e: React.PointerEvent<HTMLElement>) => {
    set({ playing: false, time: timeAt(e.clientX) });
    drag(e, (t) => set({ time: t }));
  };
  const moveKey = (e: React.PointerEvent<HTMLElement>, t: AnimationTrack, i: number) => {
    e.stopPropagation();
    set({ playing: false, trackId: t.id, key: i, time: t.keys[i].t });
    const room = [i ? t.keys[i - 1].t + 0.02 : 0, i < t.keys.length - 1 ? t.keys[i + 1].t - 0.02 : duration];
    historyGroup.onPointerDown();
    drag(e, (at) => {
      const when = Math.round(Math.min(room[1], Math.max(room[0], at)) * 100) / 100;
      patch(t.id, { keys: t.keys.map((k, j) => (j === i ? { ...k, t: when } : k)) });
      set({ time: when });
    }, historyGroup.onPointerUp);
  };
  const addKey = (e: React.MouseEvent, t: AnimationTrack) => {
    const at = Math.round(timeAt(e.clientX) * 100) / 100;
    if (t.keys.some((k) => Math.abs(k.t - at) < 0.02)) return;
    const keys = [...t.keys, { t: at, v: sampleTrack(t, at) }].sort((a, b) => a.t - b.t);
    patch(t.id, { keys });
    set({ trackId: t.id, key: keys.findIndex((k) => k.t === at), time: at, playing: false });
  };
  const at = (t: number) => `${(t / duration) * 100}%`;

  return (
    <section data-testid="movement-timeline" aria-label="Movement" className="shrink-0 border-t border-neutral-200 bg-panel text-xs dark:border-neutral-700">
      <div className="flex items-center border-b border-neutral-200 py-1 dark:border-neutral-700">
        <span className="flex w-44 shrink-0 items-center gap-0.5 px-2">
          <IconButton label={playing ? 'Pause' : 'Play the movement'} testid="movement-play" onClick={() => set({ playing: !playing, time: time ?? 0 })}>{playing ? <Pause size={14} /> : <Play size={14} />}</IconButton>
          <IconButton label="Back to rest" testid="movement-rest" disabled={time === null} onClick={endPreview}><Square size={12} /></IconButton>
          <span className="ml-auto tabular-nums text-muted">{(time ?? 0).toFixed(2)} / {Number(duration.toFixed(2))} s</span>
        </span>
        <div className="mr-4 flex-1">
          <div ref={lanes} role="slider" aria-label="Moment" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={time ?? 0} data-testid="movement-scrub" tabIndex={0}
            onKeyDown={(e) => {
              const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
              if (!step) return;
              e.preventDefault();
              e.stopPropagation();
              set({ playing: false, time: Math.min(duration, Math.max(0, (time ?? 0) + (step * duration) / 50)) });
            }}
            onPointerDown={scrub} className="relative h-6 cursor-ew-resize touch-none rounded bg-field">
            {time !== null && <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent" style={{ left: at(time) }} />}
          </div>
        </div>
      </div>
      <ul className="fp-scroll max-h-32 overflow-y-auto py-1">
        {tracks.map((t) => (
          <li key={t.id} data-testid="movement-track" className={`flex h-7 items-center ${t.id === trackId ? 'bg-accent-soft' : ''}`}>
            <button type="button" className={LABEL} aria-pressed={t.id === trackId} onClick={() => set({ trackId: t.id === trackId ? null : t.id, key: null })}>
              {targetName(t.target, object.parts)} <span className="text-muted">{CHANNELS[t.channel]} {DIRECTIONS[t.channel][t.axis]}</span>
            </button>
            <div className="relative mr-4 h-full flex-1" title="Double-click to add a key" onDoubleClick={(e) => addKey(e, t)}>
              <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-line" />
              {time !== null && <span className="pointer-events-none absolute inset-y-0 w-px bg-accent" style={{ left: at(time) }} />}
              {t.keys.map((k, i) => (
                <button
                  key={i}
                  type="button"
                  data-testid="movement-key"
                  aria-label={`Key at ${k.t.toFixed(2)} s`}
                  aria-pressed={t.id === trackId && key === i}
                  onPointerDown={(e) => moveKey(e, t, i)}
                  onClick={(e) => e.detail === 0 && set({ playing: false, trackId: t.id, key: i, time: k.t })} // keyboard
                  onDoubleClick={(e) => e.stopPropagation()}
                  className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 touch-none rounded-[2px] border ${t.id === trackId && key === i ? 'border-accent bg-accent' : 'border-muted bg-panel hover:border-accent'}`}
                  style={{ left: at(k.t) }}
                />
              ))}
            </div>
          </li>
        ))}
      </ul>
      {track && <TrackEditor key={track.id} track={track} duration={duration} onChange={(change) => patch(track.id, change)} onRemove={() => setAnimation({ ...animation, tracks: tracks.filter((t) => t !== track) })} />}
    </section>
  );
}

function TrackEditor({ track, duration, onChange, onRemove }: { track: AnimationTrack; duration: number; onChange: (c: Partial<AnimationTrack>) => void; onRemove: () => void }) {
  const { key, set } = usePreviewStore();
  const unit = useLengthUnit();
  const [show, read, suffix] = {
    move: [unit.toDisplay, unit.toMetres, unit.suffix] as const,
    turn: [(v: number) => v * DEG, (v: number) => v / DEG, '°'] as const,
    size: [(v: number) => v * 100, (v: number) => v / 100, '%'] as const,
  }[track.channel];
  const chosen = key === null ? undefined : track.keys[key];
  const edit = (change: Partial<{ t: number; v: number }>) => onChange({ keys: track.keys.map((k, i) => (i === key ? { ...k, ...change } : k)) });
  const [lo, hi] = [key ? track.keys[key - 1].t + 0.01 : 0, key !== null && key < track.keys.length - 1 ? track.keys[key + 1].t - 0.01 : duration];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-200 px-2.5 py-1.5 dark:border-neutral-700">
      <SelectField
        label="Pace"
        testid="movement-easing"
        value={track.easing}
        options={[{ value: 'smooth', label: 'Soft start and stop' }, { value: 'linear', label: 'Even' }, { value: 'bounce', label: 'Bounces' }, { value: 'step', label: 'Jumps' }]}
        onChange={(easing) => onChange({ easing: easing as Easing })}
      />
      {chosen ? (
        <>
          <span className="flex items-center gap-1.5"><span className="text-muted">At (s)</span><span className="w-16"><NumberField label="Time of the key" testid="key-time" value={chosen.t} digits={2} step={0.05} min={lo} max={hi} onCommit={(t) => { edit({ t }); set({ time: t }); }} /></span></span>
          <span className="flex items-center gap-1.5"><span className="text-muted">Amount ({suffix})</span><span className="w-20"><NumberField label="Amount" testid="key-value" value={show(chosen.v)} step={1} onCommit={(v) => edit({ v: read(v) })} /></span></span>
          <IconButton label="Delete this key" testid="key-delete" disabled={track.keys.length < 3} onClick={() => { onChange({ keys: track.keys.filter((_, i) => i !== key) }); set({ key: null }); }}><Trash2 size={13} /></IconButton>
        </>
      ) : <span className="text-muted">Choose a key to change it, or double-click the line to add one.</span>}
      <button type="button" data-testid="track-delete" onClick={onRemove} className="ml-auto rounded px-2 py-1 hover:bg-hover">Remove this movement</button>
    </div>
  );
}
