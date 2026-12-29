/**
 * E2E test bridge. Exposes `window.__floorplan` when running in dev or with `?e2e=1`.
 *
 * The 2D editor (Konva) and 3D view (WebGL) render to canvases, so Playwright can't
 * assert on DOM for most of the document. Instead, tests read the real data model via
 * this bridge and drive a few imperative helpers. Handlers are registered by the stores
 * as they come online (see state/*), keeping this module dependency-free.
 */

export interface DebugApi {
  ready: boolean;
  /** Registered by stores/modules during app init. */
  handlers: Record<string, (...args: unknown[]) => unknown>;
  /** Invoke a registered handler by name. */
  call: (name: string, ...args: unknown[]) => unknown;
}

declare global {
  interface Window {
    __floorplan?: DebugApi;
  }
}

export function debugEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return import.meta.env.DEV || new URLSearchParams(window.location.search).has('e2e');
  } catch {
    return false;
  }
}

export function installDebugApi(): void {
  if (!debugEnabled()) return;
  if (window.__floorplan) return;
  const handlers: DebugApi['handlers'] = {};
  window.__floorplan = {
    ready: true,
    handlers,
    call: (name, ...args) => {
      const fn = handlers[name];
      if (!fn) throw new Error(`[debugApi] no handler "${name}"`);
      return fn(...args);
    },
  };
}

/** Register a debug handler (no-op when the bridge is disabled). */
export function registerDebug(name: string, fn: (...args: unknown[]) => unknown): void {
  if (typeof window === 'undefined' || !window.__floorplan) return;
  window.__floorplan.handlers[name] = fn;
}
