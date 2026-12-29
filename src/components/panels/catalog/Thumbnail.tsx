// Catalog picture. Rendered lazily by render3d/items/thumbnails (three.js, so dynamic import);
// until it arrives, or if it fails, the item's plan symbol stands in.
import { useEffect, useRef, useState } from 'react';
import { itemSymbol } from '../../../render2d/symbols/itemSymbol';
import type { CatalogItemDef } from '../../../types/model';

const loaded = new Map<string, string>();

export function Thumbnail({ def }: { def: CatalogItemDef }) {
  const box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState(loaded.get(def.id) ?? '');

  useEffect(() => {
    if (url || !box.current) return;
    let live = true;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      import('../../../render3d/items/thumbnails')
        .then((m) => m.getThumbnail(def.id))
        .then((u) => {
          if (u) loaded.set(def.id, u);
          if (live) setUrl(u);
        })
        .catch(() => undefined); // the symbol stays
    });
    seen.observe(box.current);
    return () => {
      live = false;
      seen.disconnect();
    };
  }, [def.id, url]);

  return (
    <div ref={box} className="flex h-full w-full items-center justify-center">
      {url ? <img src={url} alt="" draggable={false} className="h-full w-full object-contain" /> : <PlanIcon def={def} />}
    </div>
  );
}

function PlanIcon({ def }: { def: CatalogItemDef }) {
  const { w, d } = def.build.footprint;
  const size = Math.max(w, d, 0.5) * 1.3;
  return (
    <svg viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} className="h-full text-muted" aria-hidden>
      {itemSymbol(def, w, d).map((m, i) => (
        <path
          key={i}
          d={m.d}
          fill={m.fill ? 'var(--panel)' : 'none'}
          stroke="currentColor"
          strokeWidth={1.25}
          vectorEffect="non-scaling-stroke"
          strokeDasharray={m.dash ? '3 3' : undefined}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
