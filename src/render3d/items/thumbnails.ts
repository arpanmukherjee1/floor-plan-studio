import { getCatalogItem } from '../../catalog/registry';

/**
 * Pictures for the catalog panel. Free of three.js, so UI code may import it.
 * Ready-made files come from `node scripts/catalog-sheet.mjs --write`; items without one are rendered on demand.
 */

const cache = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();

export function getThumbnail(catalogId: string): Promise<string> {
  let p = cache.get(catalogId);
  if (!p) {
    p = load(catalogId);
    cache.set(catalogId, p);
    p.catch(() => cache.delete(catalogId));
  }
  return p;
}

async function load(id: string): Promise<string> {
  const url = `${import.meta.env.BASE_URL}assets/thumbnails/${id}.webp`;
  const res = await fetch(url).catch(() => null);
  // a dev server answers missing files with index.html
  if (res?.ok && res.headers.get('content-type')?.startsWith('image/')) return url;
  return renderItemThumbnailQueued(id);
}

/** One at a time: they share a renderer. */
function renderItemThumbnailQueued(id: string): Promise<string> {
  const next = queue.then(async () => {
    const def = getCatalogItem(id);
    if (!def) throw new Error(`Unknown catalog item: ${id}`);
    const { renderItemThumbnail } = await import('./thumbnailRenderer');
    return renderItemThumbnail(def);
  });
  queue = next.catch(() => undefined);
  return next;
}
