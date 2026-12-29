// Properties row for one material slot: swatch + name, opening the swatch grid underneath.
import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { findMaterial } from '../../catalog/materials';
import { useProjectStore } from '../../state/projectStore';
import type { Id, MaterialDef } from '../../types/model';
import { MaterialGrid } from './MaterialGrid';
import { Swatch } from './Swatch';

interface Props {
  label: string;
  value: Id | undefined;
  onChange: (id: Id) => void;
  testid?: string;
  /** The one of several that is highlighted in the view. */
  active?: boolean;
  /** Limit what is offered, e.g. to roof coverings. */
  only?: (m: MaterialDef) => boolean;
}

export function MaterialField({ label, value, onChange, testid = 'prop-material', active, only }: Props) {
  const [open, setOpen] = useState(false);
  const materials = useProjectStore((s) => s.doc.materials);
  const current = findMaterial(materials, value);
  const picker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) picker.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  return (
    <div>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <span className={`min-w-0 truncate ${active ? 'font-medium text-accent-ink' : 'text-muted'}`} title={label}>
          {label}
        </span>
        <button
          type="button"
          data-testid={testid}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-8 w-40 shrink-0 items-center gap-2 rounded-md bg-field pl-1 pr-2 text-left hover:bg-hover"
        >
          <Swatch material={current} className="size-6 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{current?.name ?? 'Automatic'}</span>
          <ChevronDown size={13} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {open && (
        <div ref={picker} className="-mx-1 mt-1 flex h-72 flex-col rounded-lg border border-line pt-3">
          <MaterialGrid materials={only ? materials.filter((m) => only(m) || m.id === value) : materials} value={value} testPrefix="pick" onPick={onChange} />
        </div>
      )}
    </div>
  );
}
