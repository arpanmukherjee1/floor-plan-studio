// Titled block inside a side panel, optionally collapsible.
import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export function Section({ title, children, collapsible, aside }: { title: string; children: ReactNode; collapsible?: boolean; aside?: ReactNode }) {
  const [open, setOpen] = useState(true);
  const heading = <span className="text-[13px] font-semibold">{title}</span>;
  return (
    <section className="border-b border-line px-4 py-3 last:border-b-0">
      <div className="mb-2 flex min-h-5 items-center justify-between gap-2">
        {collapsible ? (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex flex-1 items-center justify-between">
            {heading}
            <ChevronDown size={14} className={`text-muted transition-transform ${open ? '' : '-rotate-90'}`} />
          </button>
        ) : (
          heading
        )}
        {aside}
      </div>
      {open && <div className="flex flex-col gap-1.5">{children}</div>}
    </section>
  );
}
