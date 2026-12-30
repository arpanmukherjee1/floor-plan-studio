/**
 * Path-traced photo mode, drawn over the live canvas while viewStore.threeD.render === 'photo'.
 * The live view keeps handling mouse and touch underneath, so orbiting or walking reframes the photo.
 */
import { useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import { cameraBridge } from '../cameras/cameraBridge';
import { lightingState, useLightingStore } from '../lighting/lightingStore';
import { sceneSignature } from '../lighting/sceneSignature';
import { openSky } from './openSky';
import { PhotoPanel } from './PhotoPanel';
import type { PhotoEngine } from './photoEngine';
import { F_STOPS, RESOLUTIONS, usePhotoStore } from './photoStore';

const WATCH_MS = 400;

export function PhotoView() {
  const on = useViewStore((s) => s.threeD.render === 'photo');
  return on ? <PhotoStageView /> : null;
}

function PhotoStageView() {
  const frame = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<PhotoEngine | null>(null);
  const [view, setView] = useState({ width: 0, height: 0 });
  const { resolution, samples, blur, denoise } = usePhotoStore();

  useEffect(() => {
    const el = frame.current!;
    const measure = () => setView({ width: el.clientWidth, height: el.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, []);

  // A new canvas per session: a WebGPU context cannot be handed to a second renderer.
  useEffect(() => {
    const { set } = usePhotoStore.getState();
    let stopped = false;
    let running: PhotoEngine | null = null;
    let timer = 0;
    cameraBridge.photoSamples = 0;
    set({ stage: 'starting', done: 0, message: '' });

    const start = async () => {
      const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
      if (stopped) return;
      if (!adapter || !cameraBridge.live) return set({ stage: 'unsupported' });
      const { live } = cameraBridge;
      const { PhotoEngine, NoWebGPU } = await import('./photoEngine');
      if (stopped) return;
      const canvas = document.createElement('canvas');
      canvas.className = 'pointer-events-none absolute inset-0 m-auto block h-full w-full object-contain';
      const created = await PhotoEngine.create(
        canvas,
        live,
        (stage, n) => {
          if (stopped) return;
          cameraBridge.photoSamples = stage === 'rendering' || stage === 'done' ? n : cameraBridge.photoSamples;
          const shown = usePhotoStore.getState();
          const done = stage === 'cleaning' ? shown.done : n;
          if (stage !== shown.stage || done !== shown.done) set({ stage, done }); // progress comes many times a second
        },
        (message) => !stopped && set({ stage: 'failed', message }),
      ).catch((e: unknown) => {
        if (!(e instanceof NoWebGPU)) throw e;
        if (!stopped) set({ stage: 'unsupported' });
        return null;
      });
      if (!created) return;
      if (stopped) return created.dispose();
      running = created;
      frame.current!.prepend(canvas);
      setEngine(created);

      let signature = 0;
      let seenFrom = '';
      let busy = false;
      let balance = lightingState.target.balance;
      const refresh = () => {
        if (!lightingState.baked) return; // the exposure is metered from the finished light bake
        created.setExposure(lightingState.target.exposure * 2 ** useLightingStore.getState().exposure);
        // Collecting the scene takes seconds, so not while the camera moves.
        const from = live.camera.matrixWorld.elements.join();
        const moving = from !== seenFrom && seenFrom !== '';
        seenFrom = from;
        if (busy || moving) return;
        const { content, pool } = sceneSignature(live.scene);
        const now = content ^ pool;
        if (now === signature && balance === lightingState.target.balance && !created.needsScene()) return;
        signature = now;
        balance = lightingState.target.balance;
        busy = true;
        created
          .setScene(lightingState.target, openSky(useProjectStore.getState().doc.building))
          .catch((e: unknown) => {
            console.error('[photo]', e);
            window.clearInterval(timer);
            created.stop(); // or its progress would cover the message
            if (!stopped) set({ stage: 'failed', message: e instanceof Error ? e.message : String(e) });
          })
          .finally(() => (busy = false));
      };
      refresh();
      timer = window.setInterval(refresh, WATCH_MS);
      created.start();
    };
    start().catch((e: unknown) => {
      console.error('[photo]', e);
      if (!stopped) set({ stage: 'failed', message: e instanceof Error ? e.message : String(e) });
    });
    return () => {
      stopped = true;
      window.clearInterval(timer);
      running?.dispose();
      setEngine(null);
      frame.current?.querySelector('canvas')?.remove();
      cameraBridge.photoSamples = null;
    };
  }, []);

  useEffect(() => {
    if (!engine || !view.width) return;
    const [width, height] = RESOLUTIONS[resolution].size ?? [Math.round(view.width), Math.round(view.height)];
    engine.configure({ width, height, samples, fStop: F_STOPS[blur], denoise });
  }, [engine, view, resolution, samples, blur, denoise]);

  return (
    <div ref={frame} data-testid="photo-view" className={`pointer-events-none absolute inset-0 ${engine ? 'bg-neutral-950' : ''}`}>
      <PhotoPanel save={engine ? () => engine.toPng() : null} />
    </div>
  );
}
