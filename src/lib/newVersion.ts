/**
 * Publishing replaces the script files, so a page opened before that cannot load its later parts any more.
 * Reload it then; the work comes back (persistence/, scan/saved). Not when merely offline: a reload would lose the app.
 */
export function reloadWhenOutdated(): void {
  window.addEventListener('vite:preloadError', () => void reloadIfOutdated().catch(() => undefined));
}

async function reloadIfOutdated(): Promise<void> {
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src');
  const response = await fetch(window.location.pathname, { cache: 'no-store' });
  if (running && response.ok && !(await response.text()).includes(running)) window.location.reload();
}
