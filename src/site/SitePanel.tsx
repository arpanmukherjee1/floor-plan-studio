import { useSelectionStore } from '../state/selectionStore';
import { FenceTools, ZoneTools } from './panel/DrawTools';
import { PresetButtons } from './panel/PresetButtons';
import { SelectedSiteEntity } from './panel/SelectedSiteEntity';
import { SurfaceSettings } from './panel/SurfaceSettings';

/** Outdoor settings and tools: the Site tab of the side panel. */
export function SitePanel() {
  const selected = useSelectionStore((s) => (s.selection.length === 1 ? s.selection[0] : null));
  const ref = selected?.type === 'zone' || selected?.type === 'fence' ? selected : null;
  return (
    <section data-testid="site-panel" className="flex flex-col gap-4 p-3">
      {ref && <SelectedSiteEntity refType={ref.type as 'zone' | 'fence'} id={ref.id} />}
      <PresetButtons />
      <ZoneTools />
      <FenceTools />
      <SurfaceSettings />
    </section>
  );
}
