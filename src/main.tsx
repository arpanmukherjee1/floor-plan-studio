import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { reloadWhenOutdated } from './lib/newVersion';
import { installDebugApi } from './testbridge/debugApi';

// Expose the E2E debug bridge as early as possible (dev / ?e2e=1 only).
installDebugApi();
reloadWhenOutdated();

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');

// Note: StrictMode is intentionally omitted. R3F/WebGL context creation and
// pointer-lock controls behave poorly under StrictMode double-invocation in dev.
const AllowPage = lazy(() => import('./connector/AllowPage').then((m) => ({ default: m.AllowPage })));

createRoot(container).render(
  <ErrorBoundary>
    {window.location.pathname === '/authorize' ? <Suspense fallback={null}><AllowPage /></Suspense> : <App />}
  </ErrorBoundary>,
);
