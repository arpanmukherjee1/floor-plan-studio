import { useEffect, useRef, useState } from 'react';
import { Copy, FileUp, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import type { CustomObject } from '../../types/model';
import { templatePreview } from '../preview/previews';
import { createBlank, createFromTemplate, duplicateObject, placeInPlan, refreshThumbnail } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';
import { objectFromTemplate, TEMPLATES, type ObjectTemplate } from '../templates';
import { IconButton, TextButton } from './controls';

/** Start screen: your saved objects, templates, blank, import. */
export function Library() {
  const objects = useProjectStore((s) => s.doc.customObjects);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const { importObjectFile } = await import('../io/importObject');
      await importObjectFile(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the file');
    }
  };

  return (
    <div data-testid="studio-library" className="fp-scroll h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-6 py-6">
        <div className="mb-5 flex items-center gap-2">
          <h2 className="mr-auto text-xl font-semibold">Object Studio</h2>
          <TextButton testid="studio-import" onClick={() => input.current?.click()}><FileUp size={14} /> Import</TextButton>
          <TextButton testid="studio-blank" primary onClick={createBlank}><Plus size={14} /> Blank object</TextButton>
          <input
            ref={input}
            data-testid="studio-import-input"
            type="file"
            accept=".json,.glb,application/json,model/gltf-binary"
            hidden
            onChange={(e) => {
              void importFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        {error && <p data-testid="studio-import-error" className="mb-4 text-sm text-red-500">{error}</p>}

        {objects.length > 0 && (
          <>
            <h3 className="mb-2 text-sm font-semibold">Your objects</h3>
            <div className="mb-7 grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
              {objects.map((o) => <ObjectCard key={o.id} object={o} />)}
            </div>
          </>
        )}

        <h3 className="mb-2 text-sm font-semibold">Start from a template</h3>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
          {TEMPLATES.map((t) => <TemplateCard key={t.id} template={t} />)}
        </div>
      </div>
    </div>
  );
}

const CARD = 'group overflow-hidden rounded-lg border border-neutral-200 bg-white text-left hover:border-sky-500 dark:border-neutral-700 dark:bg-neutral-800';
const PICTURE = 'aspect-[4/3] w-full bg-gradient-to-b from-neutral-100 to-neutral-200 object-contain dark:from-neutral-600 dark:to-neutral-700';

function ObjectCard({ object }: { object: CustomObject }) {
  const open = () => useStudioStore.getState().open(object.id);
  const remove = useProjectStore((s) => s.removeCustomObject);
  const missing = !object.thumbnail && object.parts.length > 0;
  useEffect(() => {
    if (missing) void refreshThumbnail(object.id);
  }, [missing, object.id]);
  return (
    <div data-testid={`object-${object.id}`} className={CARD}>
      <button type="button" data-testid="object-open" onClick={open} className="block w-full" aria-label={`Edit ${object.name}`}>
        {object.thumbnail ? <img src={object.thumbnail} alt="" className={PICTURE} /> : <div className={PICTURE} />}
      </button>
      <div className="flex items-center gap-0.5 px-2 py-1.5">
        <span className="mr-auto truncate text-sm">{object.name}</span>
        <IconButton label="Place in plan" testid="object-place" onClick={() => void placeInPlan(object.id)}><MapPin size={14} /></IconButton>
        <IconButton label="Edit" onClick={open}><Pencil size={14} /></IconButton>
        <IconButton label="Duplicate" testid="object-duplicate" onClick={() => duplicateObject(object)}><Copy size={14} /></IconButton>
        <IconButton label="Delete (also removes placed copies)" testid="object-delete" onClick={() => remove(object.id)}><Trash2 size={14} /></IconButton>
      </div>
    </div>
  );
}

function TemplateCard({ template }: { template: ObjectTemplate }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    void templatePreview(template.id, () => objectFromTemplate(template)).then((url) => live && setSrc(url));
    return () => void (live = false);
  }, [template]);
  return (
    <button type="button" data-testid={`template-${template.id}`} onClick={() => createFromTemplate(template)} className={CARD}>
      {src ? <img src={src} alt="" className={PICTURE} /> : <div className={`${PICTURE} animate-pulse`} />}
      <span className="block px-2 py-2 text-sm">{template.name}</span>
    </button>
  );
}
