// Add a paint colour or a photo of a real finish to the project's materials.
import { useRef, useState } from 'react';
import { ImagePlus, Pipette } from 'lucide-react';
import { newId } from '../../lib/id';
import { getRepository } from '../../persistence/repo';
import { useProjectStore } from '../../state/projectStore';
import type { Id } from '../../types/model';
import { Button, NumberField, TextField } from '../ui';

type Draft = { kind: 'paint'; color: string } | { kind: 'photo'; file: File; tile: number };

export function NewFinish({ onCreated }: { onCreated: (id: Id) => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [name, setName] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const save = async () => {
    if (!draft) return;
    const { addMaterial } = useProjectStore.getState();
    let id: Id;
    if (draft.kind === 'paint') {
      id = addMaterial({
        name: name || `Paint ${draft.color}`,
        kind: 'pbr',
        category: 'paint',
        flatColor: draft.color,
        pbr: { baseColor: draft.color, roughness: 0.85, metalness: 0, textureSet: 'painted_plaster_wall', tileSize: 2, tint: true, normalScale: 0.35 },
      });
    } else {
      const assetId = newId();
      await getRepository().putAssetBlob(assetId, draft.file);
      id = addMaterial({
        name: name || 'My finish',
        kind: 'pbr',
        category: 'other',
        flatColor: '#c9c5bd',
        pbr: { baseColor: '#c9c5bd', roughness: 0.7, metalness: 0, map: { kind: 'uploaded', assetId }, tileSize: draft.tile },
      });
    }
    setDraft(null);
    setName('');
    onCreated(id);
  };

  if (!draft)
    return (
      <div className="flex gap-2">
        <Button className="flex-1" data-testid="new-paint" onClick={() => setDraft({ kind: 'paint', color: '#c8b8a0' })}>
          <Pipette size={14} /> Paint colour
        </Button>
        <Button className="flex-1" data-testid="new-photo-finish" onClick={() => file.current?.click()}>
          <ImagePlus size={14} /> From photo
        </Button>
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setName(f.name.replace(/\.\w+$/, ''));
            setDraft({ kind: 'photo', file: f, tile: 1 });
          }}
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-line p-3">
      <TextField label="Name" testid="finish-name" value={name} onChange={setName} />
      {draft.kind === 'paint' ? (
        <label className="flex items-center justify-between">
          <span className="text-muted">Colour</span>
          <input
            type="color"
            data-testid="finish-color"
            value={draft.color}
            onChange={(e) => setDraft({ kind: 'paint', color: e.target.value })}
            className="h-7 w-40 cursor-pointer rounded-md bg-field p-0.5"
          />
        </label>
      ) : (
        <NumberField label="Photo covers" suffix="m" min={0.05} max={20} value={draft.tile} onChange={(tile) => setDraft({ ...draft, tile })} />
      )}
      <div className="mt-1 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => setDraft(null)}>
          Cancel
        </Button>
        <Button variant="primary" data-testid="finish-save" onClick={() => void save()}>
          Add finish
        </Button>
      </div>
    </div>
  );
}
