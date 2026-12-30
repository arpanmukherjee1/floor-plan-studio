import { lazy, Suspense, useEffect } from 'react';
import { useProjectBootstrap } from './hooks/useProjectBootstrap';
import { useAutoRooms } from './hooks/useAutoRooms';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useValidReferences } from './hooks/useValidReferences';
import { useTheme } from './hooks/useTheme';
import { useProjectStore } from './state/projectStore';
import { useViewStore } from './state/viewStore';
import { debugEnabled } from './testbridge/debugApi';
import { Canvas2D } from './render2d/Canvas2D';
import { Toolbar } from './components/shell/Toolbar';
import { TopBar } from './components/shell/TopBar';
import { RightPanel } from './components/panels/RightPanel';
import { NotesPanel } from './components/panels/NotesPanel';
import { Walkthrough3DControls } from './components/shell/Walkthrough3DControls';
import { HelpOverlay } from './components/HelpOverlay';
import { ScanReference } from './scan/ScanReference';
import { AssistantDock } from './assistant/AssistantDock';
import { startConnector } from './connector/connector';
import { PlanImport } from './planImport/PlanImport';
import { TemplateDialog } from './structures/TemplateDialog';
import { ErrorBoundary } from './components/ErrorBoundary';

// Three.js / drei live behind the 3D view — lazy-loaded so the 2D editor's initial bundle stays small.
const Scene3D = lazy(() => import('./render3d/Scene3D').then((m) => ({ default: m.Scene3D })));

const ObjectStudio = lazy(() => import('./objects/ObjectStudio').then((m) => ({ default: m.ObjectStudio })));
const ScanStudio = lazy(() => import('./scan/ScanStudio').then((m) => ({ default: m.ScanStudio })));

export default function App() {
  useTheme();
  useProjectBootstrap();
  useAutoRooms();
  useValidReferences();
  useKeyboardShortcuts();

  useEffect(() => {
    // Debug bridge is for dev/e2e only — load it (and its deps) only when enabled.
    if (debugEnabled()) void import('./testbridge/handlers').then((m) => m.registerDebugHandlers());
  }, []);

  const bootstrapped = useProjectStore((s) => s.bootstrapped);

  useEffect(() => {
    // public/scan/ sends phones here
    if (!bootstrapped || window.location.hash !== '#scan') return;
    useViewStore.getState().setMode('scan');
    // once is enough: a reload goes back to wherever the person was
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }, [bootstrapped]);

  useEffect(() => {
    if (bootstrapped) startConnector();
  }, [bootstrapped]);

  const mode = useViewStore((s) => s.mode);
  const walking = useViewStore((s) => s.mode === 'walkthrough' && s.threeD.cameraMode === 'firstPerson');
  const notesOpen = useViewStore((s) => s.notesPanelOpen);

  if (!bootstrapped) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-app text-muted">
        <span data-testid="loading">Loading…</span>
      </div>
    );
  }

  const loading = <div className="flex h-full w-full items-center justify-center text-muted">Loading…</div>;

  return (
    <div className="relative flex h-full w-full flex-col bg-app text-ink">
      <TopBar />
      <div data-testid="viewport" className="flex min-h-0 flex-1 max-md:flex-col">
        {mode === 'objects' || mode === 'scan' ? (
          <ErrorBoundary key={mode} label={mode === 'scan' ? 'the scanner' : 'the Object Studio'}>
            <div className="relative min-h-0 min-w-0 flex-1">
              <Suspense fallback={loading}>{mode === 'scan' ? <ScanStudio /> : <ObjectStudio />}</Suspense>
            </div>
          </ErrorBoundary>
        ) : (
          <>
            <div className="flex min-h-0 min-w-0 flex-1">
              {mode === 'design' ? (
                <>
                  <Toolbar />
                  <ErrorBoundary label="the 2D editor">
                    <div className="relative min-w-0 flex-1">
                      <Canvas2D />
                      <ScanReference />
                    </div>
                  </ErrorBoundary>
                </>
              ) : (
                <ErrorBoundary label="the 3D view">
                  <div className="relative min-h-0 min-w-0 flex-1">
                    <Suspense fallback={loading}>
                      <Scene3D />
                    </Suspense>
                    <Walkthrough3DControls />
                    <ScanReference />
                  </div>
                </ErrorBoundary>
              )}
            </div>
            {!walking && <RightPanel />}
          </>
        )}
      </div>
      {notesOpen && <NotesPanel />}
      <HelpOverlay />
      <TemplateDialog />
      <PlanImport />
      <AssistantDock />
    </div>
  );
}
