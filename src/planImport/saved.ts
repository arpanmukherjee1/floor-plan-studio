import { getRepository } from '../persistence/repo';
import { useImport } from './importStore';
import type { Sheet } from './sheet';

/** Keeps an unfinished import in IndexedDB, so a reload does not cost the corrections. There is at most one. */

const FILE = 'planImport:file';
const SHEETS = 'planImport:sheets';
const DEBOUNCE_MS = 400;
const UNDO_STEPS = 20;

interface Saved {
  sheets: Sheet[];
  current: number;
  pageCount: number;
}

let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

export const clearSaved = (): Promise<void> =>
  inTurn(async () => {
    const repo = getRepository();
    await Promise.all([repo.setSetting(FILE, undefined), repo.setSetting(SHEETS, undefined)]);
  });

export const loadSaved = (): Promise<(Saved & { file: File }) | null> =>
  inTurn(async () => {
    const repo = getRepository();
    const [saved, file] = await Promise.all([repo.getSetting<Saved>(SHEETS), repo.getSetting<File>(FILE)]);
    return saved?.sheets.length && file ? { ...saved, file } : null;
  });

/** Saves while the import screens are open. Returns the way to stop. */
export function rememberImport(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stored: File | null = null;
  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    const { file, sheets, current, pageCount, stage } = useImport.getState();
    if (stage !== 'check' || !file || !sheets.length) return;
    const slim = sheets.map((s) => ({ ...s, history: s.history.slice(-UNDO_STEPS) }));
    void inTurn(async () => {
      if (useImport.getState().file !== file) return; // finished or replaced meanwhile
      const repo = getRepository();
      if (stored !== file) await repo.setSetting(FILE, file);
      stored = file;
      await repo.setSetting(SHEETS, { sheets: slim, current, pageCount } satisfies Saved);
    }).catch(() => undefined); // full storage: the import still works, it just will not survive a reload
  };
  const onHide = () => {
    if (timer && document.visibilityState === 'hidden') save();
  };
  document.addEventListener('visibilitychange', onHide);
  const unsubscribe = useImport.subscribe((now, before) => {
    if (now.sheets === before.sheets && now.current === before.current && now.stage === before.stage) return;
    clearTimeout(timer);
    timer = setTimeout(save, DEBOUNCE_MS);
  });
  return () => {
    if (timer) save();
    unsubscribe();
    document.removeEventListener('visibilitychange', onHide);
  };
}
