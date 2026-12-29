import { CatalogPanel } from './CatalogPanel';
import { SitePanel } from '../../site/SitePanel';
import { PropertiesPanel } from './PropertiesPanel';

/** Right column: properties of the current selection (when any) stacked above the catalog. */
export function RightPanel() {
  return (
    <aside className="flex w-64 shrink-0 flex-col border-l border-neutral-200 dark:border-neutral-700">
      <PropertiesPanel />
      <SitePanel />
      <CatalogPanel />
    </aside>
  );
}
