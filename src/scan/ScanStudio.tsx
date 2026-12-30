import { useEffect } from 'react';
import { registerDebug } from '../testbridge/debugApi';
import { rememberReview, resumeReview } from './saved/reviewMemory';
import { useUnfinished } from './saved/unfinished';
import { ReviewScreen } from './review/ReviewScreen';
import { useScanStore } from './scanStore';
import { CaptureScreen } from './ui/CaptureScreen';
import { ScanHome } from './ui/ScanHome';

/** Phone scan capture and import (EditorMode 'scan'): start -> walk -> review -> plan. */
export function ScanStudio() {
  const stage = useScanStore((s) => s.stage);
  const busy = useScanStore((s) => s.busy);

  useEffect(() => {
    registerDebug('scanReview', () => useScanStore.getState().review?.draft ?? null);
    registerDebug('scanUnfinished', () => useUnfinished.getState().info ?? null);
    void resumeReview();
    const stop = rememberReview();
    // leaving mid-walk ends the walk; what was captured is offered again on the scan home screen
    return () => {
      stop();
      const { stage: s, goTo } = useScanStore.getState();
      if (s.name === 'capture') goTo({ name: 'home' });
    };
  }, []);

  return (
    <div data-testid="scan-studio" className="absolute inset-0 overflow-hidden bg-neutral-50 dark:bg-neutral-900">
      {stage.name === 'home' && <ScanHome />}
      {stage.name === 'capture' && <CaptureScreen mode={stage.mode} source={stage.source} resume={stage.resume} />}
      {stage.name === 'review' && <ReviewScreen />}
      {busy && stage.name !== 'capture' && (
        <div role="status" data-testid="scan-busy" className="absolute inset-0 z-20 flex items-center justify-center bg-neutral-900/40">
          <p className="rounded-lg bg-white px-5 py-3 text-sm font-medium shadow-xl dark:bg-neutral-800">{busy}</p>
        </div>
      )}
    </div>
  );
}
