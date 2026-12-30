import { useEffect, useRef, useState } from 'react';
import { Check, DoorOpen, Grid2x2, MapPin, Sofa, Undo2, X, type LucideIcon } from 'lucide-react';
import type { CaptureSession } from '../capture/captureSession';
import { guidance, type Guidance } from '../capture/guidance';
import { startPhoneCapture } from '../capture/phoneSession';
import type { Tracking } from '../capture/poseTracker';
import { buildAndReview } from '../saved/buildWalk';
import { loadWalk } from '../saved/unfinished';
import { WalkSaver } from '../saved/walkSaver';
import { useScanStore } from '../scanStore';
import { startDemoCapture } from '../testing/demoSession';
import type { CaptureMode, MarkerKind, ScanMarker } from '../types';
import { drawMiniMap } from './miniMap';

const REFRESH_MS = 200;
const FURNITURE = ['Sofa', 'Bed', 'Table', 'Chair', 'Desk', 'Wardrobe', 'Shelf', 'Fridge'];

interface Status extends Guidance {
  distance: number;
  canMark: boolean;
}

/**
 * The walk itself: camera picture with the captured points on top, a live map, what to do next, and markers.
 * Everything a finger needs sits at the bottom. The same screen plays the demo.
 */
export function CaptureScreen({ mode, source, resume = false }: { mode: CaptureMode; source: 'phone' | 'demo'; resume?: boolean }) {
  const overlay = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const backdrop = useRef<HTMLCanvasElement>(null);
  const map = useRef<HTMLCanvasElement>(null);
  const session = useRef<CaptureSession | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [markers, setMarkers] = useState<ScanMarker[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [building, setBuilding] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    let last = 0;
    let saver: WalkSaver | null = null;
    let mine: CaptureSession | null = null; // the ref may already hold the next one
    let over = false; // ended before the session was handed to us
    const { goTo, setError } = useScanStore.getState();
    const fail = (message: string) => {
      if (!live) return;
      goTo({ name: 'home' });
      setError(message);
    };

    const onFrame = (tracking: Tracking) => {
      const s = mine;
      if (!s || !live || performance.now() - last < REFRESH_MS) return;
      last = performance.now();
      saver?.tick();
      const { fusion, distance } = s.recorder;
      setStatus({ ...guidance(fusion, { tracking, distance }), distance, canMark: tracking === 'ok' && !!fusion.aim });
      drawMiniMap(map.current!, s.recorder);
    };

    const onEnd = async () => {
      const s = mine;
      if (!s) return void (over = true);
      if (live) setBuilding('Saving the scan');
      await saver?.save();
      saver?.stop();
      if (!live) return s.dispose();
      const awake = await navigator.wakeLock?.request('screen').catch(() => null); // building takes a while
      setBuilding('Building the scan');
      try {
        await buildAndReview(s.recorder, source, setBuilding, () => live);
      } catch (e) {
        fail(e instanceof Error ? e.message : 'The scan could not be built.');
      } finally {
        void awake?.release();
        s.dispose();
      }
    };

    const saved = resume ? loadWalk() : undefined;
    saved?.catch(() => undefined); // reported below, once the session waits for it
    const options = { mode, saved, canvas: canvas.current!, overlay: overlay.current!, onFrame, onEnd: () => void onEnd() };
    const start = source === 'demo' ? startDemoCapture(options, backdrop.current!) : startPhoneCapture(options);
    start.then(
      async (s) => {
        mine = s;
        if (live) {
          session.current = s;
          setMarkers(s.recorder.markers);
        }
        saver = new WalkSaver(s.recorder, source, await saved);
        if (!live) s.stop();
        if (over) void onEnd();
      },
      (e: unknown) => fail(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
      mine?.stop();
    };
  }, [mode, source, resume]);

  const addMarker = (kind: MarkerKind, label: string) => {
    session.current?.recorder.addMarker(kind, label);
    setMarkers(session.current?.recorder.markers ?? []);
    setChoosing(false);
  };
  const undoMarker = () => {
    const r = session.current?.recorder;
    if (!r) return;
    r.markers = r.markers.slice(0, -1);
    setMarkers(r.markers);
  };

  return (
    <div ref={overlay} data-testid="capture-screen" className="absolute inset-0 flex justify-center overflow-hidden text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.7)]">
      <div className={`relative h-full w-full ${source === 'demo' ? 'max-w-[56vh] bg-neutral-900' : ''}`}>
        <canvas ref={backdrop} className="absolute inset-0 h-full w-full opacity-70" />
        <canvas ref={canvas} width={560} height={1002} aria-label="Scanned points" className="absolute inset-0 h-full w-full" />

        <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent p-4 pb-10">
          <p role="status" data-testid="scan-guidance" className="min-h-12 pr-32 text-base font-medium text-pretty">
            {building ?? status?.message ?? 'Starting the camera'}
          </p>
          <ul className="mt-2 flex gap-3 text-sm">
            <Seen done={status?.floor} label="Floor" />
            <Seen done={status?.walls} label="Walls" />
            <Seen done={status?.ceiling} label="Ceiling" />
          </ul>
        </div>
        <canvas ref={map} width={240} height={240} aria-label="Map of the area scanned so far" className="absolute right-3 top-3 h-28 w-28 rounded-xl border border-white/20 bg-black/60" />

        {!building && (
          <>
            <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
              <div className="mx-auto h-7 w-7 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.5)]" />
              <p className="mt-2 text-2xl font-semibold tabular-nums">{status?.distance ? `${status.distance.toFixed(2)} m` : ' '}</p>
            </div>
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-12">
              {choosing && (
                <div className="mb-3 grid grid-cols-4 gap-2" data-testid="furniture-markers">
                  {FURNITURE.map((f) => (
                    <button key={f} type="button" onClick={() => addMarker('furniture', f)} className="min-h-11 rounded-lg bg-black/70 text-sm">
                      {f}
                    </button>
                  ))}
                </div>
              )}
              {markers.length > 0 && (
                <button type="button" onClick={undoMarker} className="mb-2 flex min-h-10 items-center gap-1.5 text-sm">
                  <MapPin size={15} className="text-amber-300" /> {markers[markers.length - 1].label} marked <Undo2 size={15} className="ml-1" /> Undo
                </button>
              )}
              <p className="mb-2 text-sm text-white/80">Aim the circle and mark:</p>
              <div className="grid grid-cols-3 gap-2">
                <MarkButton icon={DoorOpen} label="Door" disabled={!status?.canMark} onClick={() => addMarker('door', 'Door')} />
                <MarkButton icon={Grid2x2} label="Window" disabled={!status?.canMark} onClick={() => addMarker('window', 'Window')} />
                <MarkButton icon={Sofa} label="Furniture" disabled={!status?.canMark} onClick={() => setChoosing((c) => !c)} />
              </div>
              <div className="mt-3 flex gap-2">
                <button type="button" data-testid="capture-cancel" aria-label="Cancel" onClick={() => useScanStore.getState().goTo({ name: 'home' })} className="flex min-h-12 w-14 items-center justify-center rounded-xl bg-black/70">
                  <X size={20} />
                </button>
                <button type="button" data-testid="capture-finish" onClick={() => session.current?.stop()} className="min-h-12 flex-1 rounded-xl bg-sky-500 font-semibold [text-shadow:none]">
                  Finish
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Seen({ done, label }: { done?: boolean; label: string }) {
  return (
    <li className={`flex items-center gap-1 ${done ? 'text-emerald-300' : 'text-white/70'}`}>
      {done ? <Check size={15} /> : <span className="mx-1 h-1.5 w-1.5 rounded-full bg-white/60" />} {label}
    </li>
  );
}

function MarkButton({ icon: Icon, label, disabled, onClick }: { icon: LucideIcon; label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} data-testid={`mark-${label.toLowerCase()}`} className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-black/70 text-sm font-medium disabled:opacity-50">
      <Icon size={17} /> {label}
    </button>
  );
}
