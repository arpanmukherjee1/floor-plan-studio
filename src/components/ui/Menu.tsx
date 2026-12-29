// Button that opens a small list of actions; closes on outside click, Escape or choice.
import { useEffect, useState, type ReactNode } from 'react';
import { IconButton } from './Button';

export interface MenuEntry {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  testid?: string;
  /** Small grey text at the end of the row. */
  detail?: string;
  /** Draw a divider above this entry. */
  divider?: boolean;
}

export function Menu({ label, icon, entries, testid, className, onOpen }: { label: string; icon: ReactNode; entries: MenuEntry[]; testid?: string; className?: string; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className={`relative ${className ?? ''}`}>
      <IconButton label={label} active={open} data-testid={testid} onClick={() => {
        if (!open) onOpen?.();
        setOpen(!open);
      }}>
        {icon}
      </IconButton>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 top-10 z-50 w-64 rounded-lg border border-line bg-panel p-1 shadow-xl">
            {entries.map((e, i) => (
              <div key={i}>
                {e.divider && <div className="my-1 h-px bg-line" />}
                <button
                  type="button"
                  role="menuitem"
                  data-testid={e.testid}
                  onClick={() => {
                    setOpen(false);
                    e.onClick();
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-hover"
                >
                  <span className="text-muted">{e.icon}</span>
                  <span className="min-w-0 flex-1 truncate">{e.label}</span>
                  {e.detail && <span className="text-xs text-muted">{e.detail}</span>}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
