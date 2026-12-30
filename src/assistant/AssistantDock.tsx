import { lazy, Suspense } from 'react';
import { Sparkles } from 'lucide-react';
import { useConnector } from '../connector/connector';
import { useAssistant } from './assistantStore';

const Panel = lazy(() => import('./AssistantPanel'));

export function AssistantButton() {
  const open = useAssistant((s) => s.open);
  const thinking = useAssistant((s) => s.busy !== null);
  const working = useConnector((s) => s.working !== null);
  const busy = thinking || working;
  return (
    <button
      type="button"
      data-testid="assistant-toggle"
      aria-label="Ask Claude"
      aria-pressed={open}
      title={busy ? 'Claude is working' : 'Ask Claude to design or change something'}
      onClick={() => useAssistant.getState().setOpen(!open)}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium ${open ? 'bg-accent-soft text-accent-ink' : 'text-accent-ink hover:bg-hover'}`}
    >
      <Sparkles size={16} className={busy ? 'animate-pulse' : ''} />
      <span className="hidden min-[1400px]:inline">{busy ? 'Working…' : 'Ask Claude'}</span>
    </button>
  );
}

export function AssistantDock() {
  const open = useAssistant((s) => s.open);
  return open ? <Suspense fallback={null}><Panel /></Suspense> : null;
}
