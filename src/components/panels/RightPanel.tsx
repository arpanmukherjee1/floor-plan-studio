// Side panel shared by the plan and the 3D view: a tab strip over one open tab.
// On phones it is a bottom sheet; the tab strip stays visible and toggles it.
import { useEffect } from 'react';
import { Armchair, Palette, SlidersHorizontal, SwatchBook, Trees, Workflow, X } from 'lucide-react';
import { ServicesPanel } from '../../services/ServicesPanel';
import { SitePanel } from '../../site/SitePanel';
import { useSelectionStore } from '../../state/selectionStore';
import { MaterialsPanel } from '../materials/MaterialsPanel';
import { StylesPanel } from '../styles/StylesPanel';
import { CatalogPanel } from './catalog/CatalogPanel';
import { usePanelStore, type PanelTab } from './panelStore';
import { PropertiesPanel } from './properties/PropertiesPanel';

const TABS: { tab: PanelTab; label: string; icon: typeof Armchair }[] = [
  { tab: 'properties', label: 'Edit', icon: SlidersHorizontal },
  { tab: 'catalog', label: 'Catalog', icon: Armchair },
  { tab: 'materials', label: 'Materials', icon: SwatchBook },
  { tab: 'styles', label: 'Styles', icon: Palette },
  { tab: 'site', label: 'Site', icon: Trees },
  { tab: 'services', label: 'Services', icon: Workflow },
];

/** Selecting something opens its form, unless the user is busy painting, and closes it again afterwards. */
function useTabFollowsSelection() {
  const selection = useSelectionStore((s) => s.selection);
  useEffect(() => {
    const { tab, previous } = usePanelStore.getState();
    const type = selection[0]?.type;
    if (type === 'zone' || type === 'fence') usePanelStore.setState({ tab: 'site' });
    else if (type === 'servicePoint') usePanelStore.setState({ tab: 'services' });
    else if (type && tab !== 'materials' && tab !== 'styles') usePanelStore.setState({ tab: 'properties' });
    else if (!type && tab === 'properties') usePanelStore.setState({ tab: previous });
    usePanelStore.setState({ materialSlot: null });
  }, [selection]);
}

export function RightPanel() {
  useTabFollowsSelection();
  const { tab, sheetOpen, openTab, closeSheet } = usePanelStore();

  return (
    <aside
      data-testid="right-panel"
      className="flex shrink-0 flex-col border-line bg-panel max-md:border-t md:w-[312px] md:border-l"
    >
      <nav aria-label="Panel" className="flex shrink-0 border-line px-2 max-md:order-2 md:border-b">
        {TABS.map(({ tab: t, label, icon: Icon }) => (
          <button
            key={t}
            type="button"
            data-testid={`tab-${t}`}
            aria-pressed={tab === t}
            onClick={() => (tab === t && sheetOpen ? closeSheet() : openTab(t))}
            className={`relative flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-2xs transition-colors ${
              tab === t
                ? 'font-medium text-accent-ink after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent max-md:after:hidden'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Icon size={16} strokeWidth={1.75} />
            {label}
          </button>
        ))}
      </nav>
      <div
        className={`min-h-0 flex-1 flex-col max-md:relative max-md:h-[52dvh] max-md:flex-none max-md:border-b max-md:border-line ${
          sheetOpen ? 'flex' : 'flex max-md:hidden'
        }`}
      >
        <button type="button" aria-label="Close panel" onClick={closeSheet} className="absolute -top-9 right-2 rounded-full border border-line bg-panel p-1.5 shadow md:hidden">
          <X size={15} />
        </button>
        {tab === 'properties' && <PropertiesPanel />}
        {tab === 'catalog' && <CatalogPanel />}
        {tab === 'materials' && <MaterialsPanel />}
        {tab === 'styles' && <StylesPanel />}
        {tab === 'services' && (
          <div className="fp-scroll min-h-0 flex-1 overflow-y-auto">
            <ServicesPanel />
          </div>
        )}
        {tab === 'site' && (
          <div className="fp-scroll min-h-0 flex-1 overflow-y-auto">
            <SitePanel />
          </div>
        )}
      </div>
    </aside>
  );
}
