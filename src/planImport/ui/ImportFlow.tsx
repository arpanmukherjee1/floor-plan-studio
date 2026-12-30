import { useEffect, useState } from 'react';
import { FileUp, X } from 'lucide-react';
import { Button, IconButton } from '../../components/ui';
import { registerDebug } from '../../testbridge/debugApi';
import { useImport } from '../importStore';
import { usePlanImport } from '../PlanImport';
import { chooseFile, closeFile, stopImport } from '../runImport';
import { loadSaved, rememberImport } from '../saved';
import { CheckScreen } from './CheckScreen';
import { ChooseScreen } from './ChooseScreen';
import { PagesScreen } from './PagesScreen';

/** The whole import, over the rest of the app. */
export default function ImportFlow() {
  const { stage, busy } = useImport();
  const file = usePlanImport((s) => s.file);
  const [looking, setLooking] = useState(!file); // for an unfinished import

  useEffect(() => {
    registerDebug('planImport', () => {
      const { sheets, current, stage: at } = useImport.getState();
      return { stage: at, sheet: sheets[current] ? { ...sheets[current], picture: null, history: sheets[current].history.length } : null, sheets: sheets.length };
    });
    const stop = rememberImport();
    return () => {
      stop();
      closeFile();
      useImport.getState().reset();
    };
  }, []);

  useEffect(() => {
    if (file) {
      void chooseFile(file);
      return;
    }
    let live = true;
    void loadSaved()
      .catch(() => null)
      .then((saved) => {
        if (!live) return;
        if (saved && useImport.getState().stage === 'choose') useImport.setState({ ...saved, stage: 'check' });
        setLooking(false);
      });
    return () => {
      live = false;
    };
  }, [file]);

  // the editor's shortcuts would act on the project underneath
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select');
      if (typing || useImport.getState().busy) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        useImport.getState().undo();
      } else if (e.key === 'Delete' || e.key === 'Backspace' || e.key === 'Escape') window.dispatchEvent(new CustomEvent('plan-import-key', { detail: e.key }));
    };
    window.addEventListener('keydown', onKey);
    document.body.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.removeEventListener('keydown', onKey);
    };
  }, []);

  const close = usePlanImport.getState().close;
  return (
    <div data-testid="plan-import-screen" role="dialog" aria-label="Upload a floor plan" className="fixed inset-0 z-50 flex flex-col bg-app text-ink">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-panel px-3">
        <FileUp size={17} className="text-muted" />
        <h1 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{stage === 'check' ? 'Check the plan' : stage === 'pages' ? 'Choose the pages' : 'Upload a floor plan'}</h1>
        <IconButton label="Close" data-testid="import-close" onClick={close} className="size-10">
          <X size={19} />
        </IconButton>
      </header>
      <div className="relative min-h-0 flex-1">
        {stage === 'choose' && !looking && <ChooseScreen />}
        {stage === 'pages' && <PagesScreen />}
        {stage === 'check' && <CheckScreen />}
        {busy && (
          <div role="status" data-testid="import-busy" className="absolute inset-0 z-20 flex items-center justify-center bg-app/75">
            <div className="flex flex-col items-center gap-4 rounded-xl border border-line bg-panel px-8 py-6 shadow-xl">
              <span className="size-7 animate-spin rounded-full border-[3px] border-line border-t-accent" />
              <p className="text-sm font-medium">{busy}</p>
              <Button
                className="h-10"
                onClick={() => {
                  stopImport();
                  useImport.setState({ busy: null });
                }}
              >
                Stop
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
