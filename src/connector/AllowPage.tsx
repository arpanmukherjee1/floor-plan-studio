import { useEffect, useState } from 'react';
import { ShieldCheck, TriangleAlert } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import { Button } from '../components/ui';
import { browserSecret, connectorUrl, markAllowed, toolInfos } from './connector';
import { redirectHost, type ApproveRequest } from './protocol';

/** Where Claude sends the person to give it permission (the OAuth consent page at /authorize). */
export function AllowPage() {
  useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seen = useSeen();
  const q = new URLSearchParams(window.location.search);
  const redirectUri = q.get('redirect_uri') ?? '';
  const host = redirectHost(redirectUri);
  const resource = q.get('resource') ?? connectorUrl();
  const valid = host && q.get('response_type') === 'code' && q.get('code_challenge') && q.get('code_challenge_method') === 'S256' && q.get('client_id') && resource === connectorUrl();

  const allow = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: ApproveRequest = {
        secret: browserSecret(), clientId: q.get('client_id')!, redirectUri, codeChallenge: q.get('code_challenge')!, resource, state: q.get('state') ?? undefined, tools: await toolInfos(),
      };
      const res = await fetch('/connector/approve', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error();
      const { redirect } = (await res.json()) as { redirect: string };
      markAllowed(true);
      window.location.assign(redirect);
    } catch {
      setError('That did not work. Check your internet connection and try again.');
      setBusy(false);
    }
  };
  const deny = () => {
    const to = new URL(redirectUri);
    to.searchParams.set('error', 'access_denied');
    if (q.get('state')) to.searchParams.set('state', q.get('state')!);
    window.location.assign(to);
  };

  return (
    <main className="flex h-full items-center justify-center overflow-y-auto bg-app p-4 text-ink">
      <div className="w-full max-w-md rounded-xl border border-line bg-panel p-6 shadow-xl" data-testid="allow-page">
        {!valid ? (
          <>
            <h1 className="text-lg font-semibold">This link is not valid</h1>
            <p className="mt-2 text-muted">Start again from Claude: Settings, Connectors, Floor Plan Studio, Connect.</p>
          </>
        ) : (
          <>
            <ShieldCheck size={28} className="text-accent" />
            <h1 className="mt-3 text-lg font-semibold">Let Claude work in Floor Plan Studio?</h1>
            <p className="mt-2 text-muted">
              Claude will be able to see and change whichever project is open in this browser, now and later, and take pictures of it, while Floor Plan Studio is open in a tab. Every change can be undone.
            </p>
            <p className="mt-3 text-muted">
              Permission goes to <strong className="text-ink">{host === 'claude.ai' ? 'claude.ai' : new URL(redirectUri).host}</strong>. You can take it back in the app at any time, under Ask Claude.
            </p>
            <p className="mt-3 flex gap-2 rounded-lg bg-amber-500/15 p-3 text-[13px]" role="alert">
              <TriangleAlert size={16} className="mt-0.5 shrink-0" />
              {host === 'claude.ai'
                ? 'Allow it only if you have just pressed Connect in your own Claude account. If someone sent you this link, press Cancel: they would get to see and change your project.'
                : 'This goes to a program on this computer. Allow it only if you have just started connecting Claude Code yourself.'}
            </p>
            {error && <p role="alert" className="mt-3 text-red-600 dark:text-red-400">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Button onClick={deny} disabled={busy} data-testid="allow-deny">Cancel</Button>
              <Button variant="primary" onClick={() => void allow()} disabled={busy || !seen} data-testid="allow-confirm">{busy ? 'Connecting…' : 'Allow'}</Button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

/** True once the page has been in front for a second: a click meant for another window must not allow anything. */
function useSeen(): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const again = () => {
      clearTimeout(timer);
      setSeen(false);
      timer = setTimeout(() => setSeen(true), 1000);
    };
    again();
    window.addEventListener('focus', again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', again);
    };
  }, []);
  return seen;
}
