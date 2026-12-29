import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { catalogByCategory, CATEGORY_LABELS } from '../../catalog/registry';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';

export function CatalogPanel() {
  const [query, setQuery] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const placingCatalogId = useSelectionStore((s) => s.placingCatalogId);
  const placingAssetId = useSelectionStore((s) => s.placingAssetId);
  const tool = useSelectionStore((s) => s.tool);
  const startPlacing = useSelectionStore((s) => s.startPlacing);
  const stopPlacing = useSelectionStore((s) => s.stopPlacing);
  const assets = useProjectStore((s) => s.doc.uploadedAssets);
  const uploaded = assets.filter((a) => a.mime !== 'model/x-fpscan'); // room scans are not furniture

  const q = query.trim().toLowerCase();
  const groups = catalogByCategory()
    .map((g) => ({ ...g, items: g.items.filter((it) => !q || it.name.toLowerCase().includes(q)) }))
    .filter((g) => g.items.length);

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;
    setUploadError(null);
    setBusy(true);
    // GLB parsing pulls in Three.js — load it only when the user actually uploads.
    const { processUploadFile } = await import('../../lib/upload');
    for (const file of Array.from(files)) {
      const res = await processUploadFile(file);
      if (!res.ok) setUploadError(res.error ?? 'Upload failed');
    }
    setBusy(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div data-testid="catalog-panel" className="flex min-h-0 flex-1 flex-col bg-neutral-50 dark:bg-neutral-900">
      <div className="flex items-center justify-between border-b border-neutral-200 px-3 py-2 text-sm font-semibold dark:border-neutral-700">
        <span>Catalog</span>
        {tool === 'place' && (
          <button
            data-testid="catalog-stop"
            onClick={stopPlacing}
            className="rounded bg-neutral-200 px-2 py-0.5 text-xs font-normal hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600"
          >
            Done
          </button>
        )}
      </div>

      {/* uploads */}
      <div className="border-b border-neutral-200 p-2 dark:border-neutral-700">
        <button
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="flex w-full items-center justify-center gap-1.5 rounded border border-dashed border-neutral-300 px-2 py-1.5 text-xs hover:bg-neutral-200 disabled:opacity-50 dark:border-neutral-600 dark:hover:bg-neutral-800"
        >
          <Upload size={14} /> {busy ? 'Importing…' : 'Upload .glb / .gltf'}
        </button>
        <input
          ref={inputRef}
          data-testid="upload-input"
          type="file"
          accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
          multiple
          hidden
          onChange={(e) => handleFiles(e.target.files)}
        />
        {uploadError && <p className="mt-1 text-xs text-red-500">{uploadError}</p>}
        {uploaded.length > 0 && (
          <div className="mt-2 grid grid-cols-2 gap-1">
            {uploaded.map((a) => (
              <button
                key={a.id}
                data-testid={`asset-${a.id}`}
                onClick={() => startPlacing({ assetId: a.id })}
                title={a.name}
                className={`truncate rounded border px-2 py-1.5 text-left text-xs ${
                  placingAssetId === a.id
                    ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                    : 'border-neutral-200 hover:bg-neutral-200 dark:border-neutral-700 dark:hover:bg-neutral-800'
                }`}
              >
                {a.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* search */}
      <div className="border-b border-neutral-200 p-2 dark:border-neutral-700">
        <input
          data-testid="catalog-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search furniture…"
          className="w-full rounded border border-neutral-300 bg-transparent px-2 py-1 text-sm dark:border-neutral-600"
        />
      </div>

      <div className="fp-scroll flex-1 overflow-y-auto p-2">
        {groups.map(({ category, items }) => (
          <div key={category} className="mb-3">
            <div className="mb-1 px-1 text-xs font-medium uppercase tracking-wide text-neutral-400">
              {CATEGORY_LABELS[category]}
            </div>
            <div className="grid grid-cols-2 gap-1">
              {items.map((it) => (
                <button
                  key={it.id}
                  data-testid={`catalog-${it.id}`}
                  onClick={() => startPlacing({ catalogId: it.id })}
                  title={it.name}
                  className={`truncate rounded border px-2 py-1.5 text-left text-xs transition-colors ${
                    placingCatalogId === it.id
                      ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                      : 'border-neutral-200 hover:bg-neutral-200 dark:border-neutral-700 dark:hover:bg-neutral-800'
                  }`}
                >
                  {it.name}
                </button>
              ))}
            </div>
          </div>
        ))}
        {groups.length === 0 && <p className="px-1 text-xs text-neutral-400">No matches.</p>}
      </div>

      {tool === 'place' && (
        <div className="border-t border-neutral-200 px-3 py-2 text-xs text-neutral-500 dark:border-neutral-700">
          Click on the plan to place. Esc to stop.
        </div>
      )}
    </div>
  );
}
