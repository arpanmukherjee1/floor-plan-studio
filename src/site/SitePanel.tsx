import { useState } from 'react';
import { ChevronDown, ChevronRight, Trees } from 'lucide-react';
import { useSelectionStore } from '../state/selectionStore';
import { FenceTools, ZoneTools } from './panel/DrawTools';
import { PresetButtons } from './panel/PresetButtons';
import { SelectedSiteEntity } from './panel/SelectedSiteEntity';
import { SurfaceSettings } from './panel/SurfaceSettings';

/** Outdoor settings and tools shown in the right-hand panel. Opens by itself when a zone or fence is selected. */
export function SitePanel() {
  const [open, setOpen] = useState(false);
  const selected = useSelectionStore((s) => (s.selection.length === 1 ? s.selection[0] : null));
  const ref = selected?.type === 'zone' || selected?.type === 'fence' ? selected : null;
  return (
    <section data-testid="site-panel" className="flex shrink-0 flex-col border-b border-neutral-200 dark:border-neutral-700">
      <button
        data-testid="site-panel-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
      >
        <Trees size={14} />
        <span className="flex-1">Outdoors</span>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      {ref && <SelectedSiteEntity refType={ref.type as 'zone' | 'fence'} id={ref.id} />}
      {open && (
        <div className="flex max-h-[55vh] flex-col gap-4 overflow-y-auto px-3 pb-3">
          <PresetButtons />
          <ZoneTools />
          <FenceTools />
          <SurfaceSettings />
        </div>
      )}
    </section>
  );
}
