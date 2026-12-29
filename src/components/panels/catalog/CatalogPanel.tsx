// Catalog tab: built-in furniture, custom objects from the Object Studio and uploaded models.
import { useState, type ReactNode } from 'react';
import { Box, Shapes } from 'lucide-react';
import { catalogByCategory, CATEGORY_LABELS } from '../../../catalog/registry';
import { useEditStore } from '../../../render3d/edit/editStore';
import { useProjectStore } from '../../../state/projectStore';
import { useSelectionStore } from '../../../state/selectionStore';
import { useViewStore } from '../../../state/viewStore';
import type { CatalogCategory, ItemSource } from '../../../types/model';
import { Button, SearchInput } from '../../ui';
import { replaceItem, startPlacingSource } from '../itemActions';
import { usePanelStore } from '../panelStore';
import { CatalogCard } from './CatalogCard';
import { Thumbnail } from './Thumbnail';
import { UploadButton } from './UploadButton';

type Filter = CatalogCategory | 'all' | 'mine';

export function CatalogPanel() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const { placingCatalogId, placingAssetId, placingCustomId, tool, stopPlacing } = useSelectionStore();
  const assets = useProjectStore((s) => s.doc.uploadedAssets);
  const uploaded = assets.filter((a) => a.mime !== 'model/x-fpscan'); // room scans are not furniture
  const customs = useProjectStore((s) => s.doc.customObjects);
  const in3D = useViewStore((s) => s.mode === 'walkthrough');
  const replacing = useEditStore((s) => s.replacingItemId);

  const q = query.trim().toLowerCase();
  const matches = (text: string) => !q || text.toLowerCase().includes(q);
  const all = catalogByCategory();
  const groups = all
    .filter((g) => q || filter === 'all' || g.category === filter)
    .map((g) => ({ ...g, items: g.items.filter((it) => matches([it.name, CATEGORY_LABELS[g.category], ...(it.tags ?? [])].join(' '))) }))
    .filter((g) => g.items.length);
  const showMine = q || filter === 'all' || filter === 'mine';
  const myObjects = showMine ? customs.filter((c) => matches(c.name)) : [];
  const myUploads = showMine ? uploaded.filter((a) => matches(a.name)) : [];

  const pick = (source: ItemSource) => {
    if (replacing) return replaceItem(replacing, source);
    startPlacingSource(source);
    usePanelStore.getState().closeSheet(); // on a phone the sheet would cover the plan
  };
  const stop = () => {
    useEditStore.getState().setReplacing(null);
    stopPlacing();
  };

  return (
    <div data-testid="catalog-panel" className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-2 px-4 py-3">
        <SearchInput testid="catalog-search" value={query} onChange={setQuery} placeholder="Search furniture" />
        <select
          data-testid="catalog-filter"
          aria-label="Category"
          value={filter}
          onChange={(e) => setFilter(e.target.value as Filter)}
          className="h-8 w-28 shrink-0 rounded-md bg-field px-2 outline-none"
        >
          <option value="all">All</option>
          <option value="mine">My objects</option>
          {all.map((g) => (
            <option key={g.category} value={g.category}>
              {CATEGORY_LABELS[g.category]}
            </option>
          ))}
        </select>
      </div>

      {(replacing || tool === 'place') && (
        <div className="mx-4 mb-3 flex items-center justify-between gap-2 rounded-lg bg-accent-soft py-1.5 pl-3 pr-1.5 text-accent-ink">
          <span>{replacing ? 'Pick a replacement' : in3D ? 'Click in the room to place it' : 'Click on the plan to place it'}</span>
          <Button variant="ghost" className="h-7 px-2" data-testid="catalog-stop" onClick={stop}>
            {replacing ? 'Cancel' : 'Done'}
          </Button>
        </div>
      )}

      <div className="fp-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {myObjects.length + myUploads.length > 0 && (
          <Group title="My objects">
            {myObjects.map((o) => (
              <CatalogCard key={o.id} testid={`custom-${o.id}`} name={o.name} active={placingCustomId === o.id} source={{ kind: 'custom', customObjectId: o.id }} onPick={pick}>
                <Picture url={o.thumbnail} />
              </CatalogCard>
            ))}
            {myUploads.map((a) => (
              <CatalogCard key={a.id} testid={`asset-${a.id}`} name={a.name} active={placingAssetId === a.id} source={{ kind: 'uploaded', assetId: a.id }} onPick={pick}>
                <Picture url={a.thumbnail} />
              </CatalogCard>
            ))}
          </Group>
        )}
        {groups.map(({ category, items }) => (
          <Group key={category} title={CATEGORY_LABELS[category]}>
            {items.map((it) => (
              <CatalogCard key={it.id} testid={`catalog-${it.id}`} name={it.name} active={placingCatalogId === it.id} source={{ kind: 'catalog', catalogItemId: it.id }} onPick={pick}>
                <Thumbnail def={it} />
              </CatalogCard>
            ))}
          </Group>
        ))}
        {groups.length + myObjects.length + myUploads.length === 0 && (
          <p className="py-6 text-center text-muted">{q ? `Nothing matches “${query}”.` : 'Nothing here yet. Upload a model or build one in Objects.'}</p>
        )}
      </div>

      <div className="flex gap-2 border-t border-line p-3">
        <Button className="flex-1" data-testid="open-object-studio" onClick={() => useViewStore.getState().setMode('objects')}>
          <Shapes size={14} /> Build object
        </Button>
        <UploadButton />
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-4">
      <h4 className="mb-1.5 text-xs font-medium text-muted">{title}</h4>
      <div className="grid grid-cols-2 gap-2">{children}</div>
    </div>
  );
}

function Picture({ url }: { url?: string }) {
  return (
    <div className="flex h-full items-center justify-center text-muted">
      {url ? <img src={url} alt="" draggable={false} className="h-full object-contain" /> : <Box size={26} strokeWidth={1.25} />}
    </div>
  );
}
