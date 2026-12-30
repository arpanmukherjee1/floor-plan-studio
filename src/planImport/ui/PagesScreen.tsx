import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from '../../components/ui';
import { useImport } from '../importStore';
import { readPages, thumbnail } from '../runImport';

/** Thumbnails of a PDF with several pages. */
export function PagesScreen() {
  const { pageCount, error } = useImport();
  const [chosen, setChosen] = useState<number[]>([]);
  const toggle = (page: number) => setChosen((c) => (c.includes(page) ? c.filter((p) => p !== page) : [...c, page].sort((a, b) => a - b)));
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
        <p className="mb-4 text-sm text-muted">Tap the pages with floor plans. Each one becomes a storey, the first at the bottom.</p>
        {error && <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] md:gap-4">
          {Array.from({ length: pageCount }, (_, i) => (
            <Page key={i} page={i + 1} order={chosen.indexOf(i + 1)} many={chosen.length > 1} onToggle={() => toggle(i + 1)} />
          ))}
        </ul>
      </div>
      <footer className="flex items-center justify-end gap-3 border-t border-line bg-panel p-3">
        <Button className="h-11 px-5 text-sm" onClick={() => useImport.getState().reset()}>
          Another file
        </Button>
        <Button variant="primary" className="h-11 px-6 text-sm" data-testid="import-read-pages" disabled={!chosen.length} onClick={() => void readPages(chosen)}>
          {chosen.length > 1 ? `Read ${chosen.length} pages` : 'Read this page'}
        </Button>
      </footer>
    </div>
  );
}

function Page({ page, order, many, onToggle }: { page: number; order: number; many: boolean; onToggle: () => void }) {
  const box = useRef<HTMLLIElement>(null);
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    // drawn when scrolled to: a set of drawings can have a hundred pages
    let live = true;
    const observer = new IntersectionObserver(
      (seen) => {
        if (!seen.some((s) => s.isIntersecting)) return;
        observer.disconnect();
        void thumbnail(page)
          .then((url) => live && setImage(url))
          .catch(() => undefined);
      },
      { rootMargin: '200px' },
    );
    observer.observe(box.current!);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [page]);
  const on = order >= 0;
  return (
    <li ref={box}>
      <button
        type="button"
        aria-pressed={on}
        data-testid="import-page"
        onClick={onToggle}
        className={`relative block w-full overflow-hidden rounded-lg border-2 bg-panel text-left ${on ? 'border-accent' : 'border-line hover:border-muted'}`}
      >
        <span className="flex aspect-[4/3] items-center justify-center bg-white p-2">
          {image ? <img src={image} alt="" className="max-h-full max-w-full object-contain" /> : <span className="h-3/4 w-4/5 animate-pulse rounded bg-neutral-100" />}
        </span>
        <span className="block border-t border-line px-3 py-2 text-sm font-medium">Page {page}</span>
        {on && <span className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white">{many ? order + 1 : <Check size={16} />}</span>}
      </button>
    </li>
  );
}
