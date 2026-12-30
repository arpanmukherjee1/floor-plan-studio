import { useScanStore } from '../scanStore';
import { loadReview, loadUnfinished, saveDraft } from './unfinished';

/** Keeps the review on screen and its corrections across a reload. */

const DEBOUNCE_MS = 400;
const UNDO_STEPS = 30;

/** When the scan screen opens: straight back to the review if that is where the person was. */
export async function resumeReview({ evenIfClosed = false } = {}): Promise<void> {
  const idle = () => {
    const { stage, review, busy } = useScanStore.getState();
    return stage.name === 'home' && !review && !busy;
  };
  const info = await loadUnfinished();
  if (!info?.review || !(info.review.open || evenIfClosed) || !idle()) return;
  const { setBusy, setError, openReview } = useScanStore.getState();
  setBusy('Opening your scan');
  try {
    const saved = await loadReview();
    if (saved) openReview(saved.review, saved.history);
    else setBusy(null);
  } catch {
    setError('The saved scan could not be read.');
  }
}

export function rememberReview(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    const { review, history, stage } = useScanStore.getState();
    if (review) void saveDraft({ draft: review.draft, history: history.slice(-UNDO_STEPS) }, stage.name === 'review').catch(() => undefined);
  };
  const onHide = () => {
    if (timer && document.visibilityState === 'hidden') save();
  };
  document.addEventListener('visibilitychange', onHide);
  const unsubscribe = useScanStore.subscribe((now, before) => {
    // a new review is stored by reviewScan; here only its corrections, and leaving or reopening it
    const sameScan = now.review && before.review && now.review.file === before.review.file;
    if (!sameScan || (now.review === before.review && now.stage === before.stage)) return;
    clearTimeout(timer);
    timer = setTimeout(save, DEBOUNCE_MS);
  });
  return () => {
    if (timer) save();
    unsubscribe();
    document.removeEventListener('visibilitychange', onHide);
  };
}
