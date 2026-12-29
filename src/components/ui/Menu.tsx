// Button that opens a small list of actions; closes on outside click, Escape or choice.
import { useEffect, useState, type ReactNode } from 'react';
import { IconButton } from './Button';

export interface MenuEntry {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  testid?: string;
  /** Draw a divider above this entry. */
  divider?: boolean;
}

export function Menu({ label, icon, entries, testid, className }: { label: string; icon: ReactNode; entries: MenuEntry[]; testid?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className={`relative ${className ?? ''}`}>
      <IconButton label={label} active={open} data-testid={testid} onClick={() => setOpen(!open)}>
        {icon}
      </IconButton>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 top-10 z-50 w-56 rounded-lg border border-line bg-panel p-1 shadow-xl">
            {entries.map((e) => (
              <div key={e.label}>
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
                  {e.label}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
