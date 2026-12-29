import { lazy, Suspense, useEffect } from 'react';
import { useProjectBootstrap } from './hooks/useProjectBootstrap';
import { useAutoRooms } from './hooks/useAutoRooms';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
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
import { ErrorBoundary } from './components/ErrorBoundary';
import { ScanReference } from './scan/ScanReference';

// Three.js / drei live behind the 3D view — lazy-loaded so the 2D editor's initial bundle stays small.
const Scene3D = lazy(() => import('./render3d/Scene3D').then((m) => ({ default: m.Scene3D })));

const ObjectStudio = lazy(() => import('./objects/ObjectStudio').then((m) => ({ default: m.ObjectStudio })));
const ScanStudio = lazy(() => import('./scan/ScanStudio').then((m) => ({ default: m.ScanStudio })));

export default function App() {
  useTheme();
  useProjectBootstrap();
  useAutoRooms();
  useKeyboardShortcuts();

  useEffect(() => {
    // Debug bridge is for dev/e2e only — load it (and its deps) only when enabled.
    if (debugEnabled()) void import('./testbridge/handlers').then((m) => m.registerDebugHandlers());
  }, []);

  const bootstrapped = useProjectStore((s) => s.bootstrapped);
  const mode = useViewStore((s) => s.mode);
  const notesOpen = useViewStore((s) => s.notesPanelOpen);

  useEffect(() => {
    // public/scan/ sends phones here
    if (bootstrapped && window.location.hash === '#scan') useViewStore.getState().setMode('scan');
  }, [bootstrapped]);

  if (!bootstrapped) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-neutral-50 text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400">
        <span data-testid="loading">Loading…</span>
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full flex-col bg-neutral-50 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <TopBar />
      <div data-testid="viewport" className="flex min-h-0 flex-1">
        {mode === 'design' ? (
          <>
            <Toolbar />
            <ErrorBoundary label="the 2D editor">
              <div className="relative min-w-0 flex-1">
                <Canvas2D />
                <ScanReference />
              </div>
            </ErrorBoundary>
            <RightPanel />
          </>
        ) : mode === 'objects' || mode === 'scan' ? (
          <ErrorBoundary label={mode === 'scan' ? 'the scanner' : 'the Object Studio'}>
            <Suspense fallback={null}>
              <div className="relative min-h-0 min-w-0 flex-1">{mode === 'scan' ? <ScanStudio /> : <ObjectStudio />}</div>
            </Suspense>
          </ErrorBoundary>
        ) : (
          <ErrorBoundary label="the 3D view">
            <div className="relative min-h-0 min-w-0 flex-1">
              <Suspense
                fallback={
                  <div className="flex h-full w-full items-center justify-center text-sm text-neutral-500">
                    Loading 3D…
                  </div>
                }
              >
                <Scene3D />
              </Suspense>
              <Walkthrough3DControls />
              <ScanReference />
            </div>
          </ErrorBoundary>
        )}
      </div>
      {debugEnabled() && <DebugPanel />}
      {notesOpen && <NotesPanel />}
      <HelpOverlay />
    </div>
  );
}

function DebugPanel() {
  const walls = useProjectStore((s) => s.doc.building.floors[0]?.walls.length ?? 0);
  const floors = useProjectStore((s) => s.doc.building.floors.length);
  const units = useProjectStore((s) => s.settings.units);
  return (
    <div
      data-testid="debug-panel"
      className="border-t border-neutral-200 bg-neutral-100 px-3 py-1 font-mono text-xs text-neutral-500 dark:border-neutral-700 dark:bg-neutral-800/50"
    >
      walls(L0): {walls} · floors: {floors} · units: {units}
    </div>
  );
}
