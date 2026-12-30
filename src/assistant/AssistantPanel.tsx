import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Mic, MessageSquarePlus, Paperclip, Settings2, Sparkles, Square, Undo2, X } from 'lucide-react';
import { Button, IconButton } from '../components/ui';
import { useProjectStore } from '../state/projectStore';
import { ACCEPT, toAttachment } from './attachments';
import { useAssistant, type Attachment, type Entry } from './assistantStore';
import { Connect } from './Connect';
import { useConnection } from './connection';
import { useVoice } from './useVoice';

const EXAMPLES = [
  'Make a two-bedroom flat of 70 m², furnished in Japandi style',
  'Turn the attached sketch into a plan',
  'Paint the living room sage green and swap the sofa for a bigger one',
  'Build a warehouse of 40 by 25 m with a small office',
  'Build a round oak side table with three slanted legs',
];

const conversation = () => import('./conversation');

export default function AssistantPanel() {
  const connected = useConnection((s) => !!s.key);
  const { entries, busy, spent, setOpen } = useAssistant();
  const [settings, setSettings] = useState(false);
  const connecting = settings || !connected;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => list.current?.scrollTo({ top: list.current.scrollHeight }), [entries, busy]);
  useEffect(() => setSettings(false), [connected]);

  return (
    <aside
      data-testid="assistant-panel"
      data-ui-overlay
      aria-label="Claude"
      className="fixed inset-x-0 bottom-0 z-30 flex h-[60dvh] flex-col rounded-t-xl border border-line bg-panel shadow-2xl md:inset-x-auto md:bottom-4 md:left-16 md:h-[min(36rem,calc(100dvh-6rem))] md:w-96 md:rounded-xl"
    >
      <header className="flex items-center gap-1 border-b border-line py-1.5 pl-3 pr-1.5">
        <Sparkles size={16} className="text-accent" />
        <h2 className="flex-1 font-semibold">Claude</h2>
        {spent > 0 && <span className="mr-1 text-xs text-muted" title="Estimated API cost of this conversation">{spent < 0.01 ? 'under $0.01' : `about $${spent.toFixed(2)}`}</span>}
        {connected && <IconButton label="New conversation" disabled={!entries.length} onClick={() => void conversation().then((c) => c.newConversation())}><MessageSquarePlus size={16} /></IconButton>}
        {connected && <IconButton label="Claude settings" active={settings} data-testid="assistant-settings" onClick={() => setSettings(!settings)}><Settings2 size={16} /></IconButton>}
        <IconButton label="Close" data-testid="assistant-close" onClick={() => setOpen(false)}><X size={16} /></IconButton>
      </header>
      {connecting ? (
        <Connect />
      ) : (
        <>
          <div ref={list} className="fp-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3" aria-live="polite">
            {!entries.length && (
              <div className="space-y-1.5">
                <p className="text-muted">Ask for a whole building or a small change, by typing or talking.</p>
                {EXAMPLES.map((e) => (
                  <button key={e} type="button" onClick={() => useAssistant.getState().setDraft(e)} className="block w-full rounded-lg border border-line px-3 py-2 text-left hover:bg-hover">{e}</button>
                ))}
              </div>
            )}
            {entries.map((e, i) => <Line key={e.id} entry={e} last={i === entries.length - 1} />)}
            {busy && (
              <p className="flex items-center gap-2 text-muted" data-testid="assistant-busy">
                <span className="size-2 animate-pulse rounded-full bg-accent" />{busy}…
              </p>
            )}
          </div>
          <Composer />
        </>
      )}
    </aside>
  );
}

function Line({ entry: { from, text, aside, files, code, changed }, last }: { entry: Entry; last: boolean }) {
  const undo = useProjectStore((s) => s.undo);
  const [undone, setUndone] = useState(false);
  if (from === 'you')
    return (
      <div className="ml-8 whitespace-pre-wrap break-words rounded-lg bg-accent-soft px-3 py-2" data-testid="assistant-you">
        {text}
        {files?.map((f) => <span key={f} className="mt-1 flex items-center gap-1 text-xs text-muted"><Paperclip size={12} />{f}</span>)}
      </div>
    );
  return (
    <div data-testid={from === 'error' ? 'assistant-error' : 'assistant-reply'} role={from === 'error' ? 'alert' : undefined}>
      <p className={`whitespace-pre-wrap break-words ${from === 'error' ? 'text-red-600 dark:text-red-400' : aside ? 'text-[13px] text-muted' : ''}`}>{text}</p>
      {code === 'badKey' && <Button className="mt-1.5" onClick={() => useConnection.getState().setKey(null)}>Enter another key</Button>}
      {last && changed && !undone && (
        <Button className="mt-1.5" data-testid="assistant-undo" onClick={() => (undo(), setUndone(true))}><Undo2 size={14} /> Undo this</Button>
      )}
    </div>
  );
}

function Composer() {
  const { draft, setDraft, busy } = useAssistant();
  const [files, setFiles] = useState<Attachment[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const before = useRef(''); // typed before talking

  const submit = (text = draft) => {
    if (busy || (!text.trim() && !files.length)) return;
    setFiles([]);
    void conversation().then((c) => c.send(text.trim() || 'Turn this into a plan.', files));
  };
  const join = (words: string) => [before.current, words].filter(Boolean).join(' ');
  const voice = useVoice((words) => setDraft(join(words)), (words) => submit(join(words)));
  const attach = (list: Iterable<File>) => {
    setProblem(null);
    for (const f of list) toAttachment(f).then((a) => setFiles((now) => [...now, a].slice(-6)), (e: Error) => setProblem(e.message));
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(140, el.scrollHeight)}px`;
  }, [draft]);

  return (
    <form
      className="border-t border-line p-2 max-md:pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      onSubmit={(e) => (e.preventDefault(), submit())}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => (e.preventDefault(), attach(e.dataTransfer.files))}
    >
      {files.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {files.map((f, i) => (
            <span key={i} className="flex max-w-full items-center gap-1 rounded-md bg-field py-0.5 pl-2 text-xs">
              <span className="truncate">{f.name}</span>
              <button type="button" aria-label={`Remove ${f.name}`} className="p-1" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      {(problem ?? voice.problem) && <p role="alert" className="mb-1.5 text-xs text-red-600 dark:text-red-400">{problem ?? voice.problem}</p>}
      <div className="flex items-end gap-1 rounded-lg bg-field p-1">
        <IconButton label="Attach a picture or PDF" onClick={() => picker.current?.click()}><Paperclip size={16} /></IconButton>
        <textarea
          ref={box}
          data-testid="assistant-input"
          aria-label="Message to Claude"
          rows={1}
          value={draft}
          placeholder={voice.listening ? 'Listening…' : 'What should change?'}
          onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => e.clipboardData.files.length && (e.preventDefault(), attach(e.clipboardData.files))}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), submit())}
          className="min-h-8 flex-1 resize-none bg-transparent px-1 py-1.5 outline-none"
        />
        {voice.available && (
          <IconButton
            label={voice.listening ? 'Stop listening and send' : 'Talk (your browser turns speech into text)'}
            active={voice.listening}
            data-testid="assistant-mic"
            disabled={!!busy}
            className={voice.listening ? 'animate-pulse' : ''}
            onClick={() => (voice.listening ? voice.stop() : ((before.current = draft), voice.start()))}
          >
            <Mic size={16} />
          </IconButton>
        )}
        {busy ? (
          <IconButton label="Stop" data-testid="assistant-stop" onClick={() => void conversation().then((c) => c.stop())}><Square size={14} fill="currentColor" /></IconButton>
        ) : (
          <button type="submit" aria-label="Send" title="Send" data-testid="assistant-send" disabled={!draft.trim() && !files.length} className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-white hover:bg-accent-strong disabled:opacity-35"><ArrowUp size={16} /></button>
        )}
      </div>
      <input ref={picker} type="file" data-testid="assistant-file" accept={ACCEPT} multiple hidden onChange={(e) => (attach([...(e.target.files ?? [])]), (e.target.value = ''))} />
    </form>
  );
}
