import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { connectorAvailable, connectorUrl, revoke, useConnector } from '../connector/connector';
import { Button, Segmented } from '../components/ui';
import { MODELS, useConnection, type ModelId } from './connection';

const link = 'inline-flex items-center gap-1 text-accent-ink underline underline-offset-2';

/** The two ways to use Claude here: in this panel with an API key, or from Claude's own app on any plan. Both can be on at once. */
export function Connect() {
  const [way, setWay] = useState<'plan' | 'key'>('key');
  return (
    <div className="fp-scroll min-h-0 flex-1 overflow-y-auto p-3" data-testid="assistant-connect">
      <Segmented className="flex w-full" value={way} onChange={setWay} options={[
        { value: 'key', label: 'Chat here', testid: 'connect-key' },
        { value: 'plan', label: 'Claude app', testid: 'connect-plan' },
      ]} />
      {way === 'plan' ? <Plan /> : <ApiKey />}
    </div>
  );
}

function Plan() {
  const { state, grants } = useConnector();
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard.writeText(connectorUrl()).then(() => (setCopied(true), setTimeout(() => setCopied(false), 2000)));
  if (grants.length)
    return (
      <div className="mt-3 space-y-3">
        <p>{state === 'on' ? 'Claude is connected to this browser.' : 'Connecting…'} Ask it in the Claude app, for example “In Floor Plan Studio, furnish the living room”. Keep this tab open.</p>
        <a className={link} href="https://claude.ai/new?q=In%20Floor%20Plan%20Studio%2C%20" target="_blank" rel="noreferrer">Open Claude <ExternalLink size={13} /></a>
        {grants.map((g) => (
          <div key={g.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
            <span>{g.host === 'claude.ai' ? 'Claude' : 'Claude Code'}<span className="block text-xs text-muted">since {new Date(g.since).toLocaleDateString()}</span></span>
            <Button variant="danger" data-testid="connector-revoke" onClick={() => revoke(g.id)}>Disconnect</Button>
          </div>
        ))}
      </div>
    );
  return (
    <div className="mt-3 space-y-3">
      <p>Uses your Claude subscription, with nothing extra to pay. You talk or type in the Claude app, and it works on the project in this tab.</p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>Open <a className={link} href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">Claude’s connectors <ExternalLink size={13} /></a>, choose Add, then Add custom connector.</li>
        <li>
          Paste this address:
          <span className="mt-1 flex items-center gap-1 rounded-md bg-field p-1 pl-2">
            <code className="min-w-0 flex-1 truncate text-xs" data-testid="connector-url">{connectorUrl()}</code>
            <Button variant="ghost" className="h-7 px-2" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Copied' : 'Copy'}</Button>
          </span>
        </li>
        <li>Choose Connect, in this same browser, and tap Allow.</li>
      </ol>
      {!connectorAvailable() && <p className="rounded-lg bg-amber-500/15 p-2 text-[13px]">This works on the published site only, not on this local copy.</p>}
    </div>
  );
}

function ApiKey() {
  const { key, model, setKey, setModel } = useConnection();
  const [draft, setDraft] = useState('');
  const [remember, setRemember] = useState(true);
  const fits = /^sk-ant-\S{20,}$/.test(draft.trim());
  return (
    <div className="mt-3 space-y-3">
      <p>Chat with Claude right here, by typing or talking. {key ? 'Each request costs a few cents to a few dollars, paid from your API credit.' : 'Set it up once:'}</p>
      {key ? (
        <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
          <span>Key ending in {key.slice(-4)}</span>
          <Button variant="danger" data-testid="key-remove" onClick={() => setKey(null)}>Remove</Button>
        </div>
      ) : (
        <form className="space-y-2" onSubmit={(e) => (e.preventDefault(), fits && setKey(draft.trim(), remember))}>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              On a Max, Ultra or Team plan, claim your monthly API credit ($100 on Max): in <a className={link} href="https://claude.ai/settings/billing" target="_blank" rel="noreferrer">Claude’s billing settings <ExternalLink size={13} /></a>, under API credits.
              <span className="block text-xs text-muted">On other plans, buy credit in the Claude Console.</span>
            </li>
            <li>In the same organization, <a className={link} href="https://platform.claude.com/keys/api-keys" target="_blank" rel="noreferrer">create an API key <ExternalLink size={13} /></a>.</li>
            <li>Paste it here:</li>
          </ol>
          <input type="password" autoComplete="off" data-testid="key-input" aria-label="API key" placeholder="sk-ant-…" value={draft} onChange={(e) => setDraft(e.target.value)} className="h-9 w-full rounded-md bg-field px-2 outline-none focus:ring-1 focus:ring-accent" />
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember on this device</label>
          <Button type="submit" variant="primary" className="w-full" disabled={!fits} data-testid="key-save">Start chatting</Button>
          <p className="text-xs text-muted">Requests cost a few cents to a few dollars each. The key stays in this browser and is sent to Anthropic only. Do not save it on a shared computer.</p>
        </form>
      )}
      <fieldset className="space-y-1">
        <legend className="mb-1 text-muted">Model</legend>
        {MODELS.map((m) => (
          <label key={m.id} className="flex items-center gap-2">
            <input type="radio" name="model" checked={model === m.id} onChange={() => setModel(m.id as ModelId)} /> {m.name} <span className="text-xs text-muted">{m.note}</span>
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-muted">Anthropic keeps requests to Opus and Sonnet for 30 days. If one model declines a request, another Claude model may answer it.</p>
    </div>
  );
}
