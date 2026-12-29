import { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { findMaterial } from '../../catalog/materials';
import { getRepository } from '../../persistence/repo';
import { useProjectStore } from '../../state/projectStore';
import type { Id, MaterialCategory, MaterialDef, TextureRef } from '../../types/model';
import { ColorField, SelectField, Slider } from '../panels/controls';
import { copyMaterial, isBuiltin, TEXTURE_SETS, type Pbr } from './materialActions';
import { MaterialSwatch } from './MaterialSwatch';
import { uploadTexture } from './uploadTexture';

const CATEGORIES: MaterialCategory[] = ['wood', 'fabric', 'metal', 'stone', 'tile', 'paint', 'glass', 'plant', 'other'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const BLACK = '#000000';

/**
 * Edits one material. Built-in materials are copied on the first change; `onChange` then receives the
 * copy's id so the caller can assign it. Without `onChange` the copy is created but nothing uses it.
 */
export function MaterialEditor({ materialId, onChange }: { materialId: Id; onChange?: (id: Id) => void }) {
  const materials = useProjectStore((s) => s.doc.materials);
  const def = findMaterial(materials, materialId);
  const [error, setError] = useState('');
  if (!def) return null;
  const p: Pbr = def.pbr ?? { baseColor: def.flatColor, roughness: 0.8, metalness: 0 };

  const patch = (change: Partial<Omit<MaterialDef, 'id'>>) => {
    if (isBuiltin(def.id)) onChange?.(copyMaterial(def.id, change));
    else useProjectStore.getState().updateMaterial(def.id, change);
  };
  const pbr = (change: Partial<Pbr>) => patch({ pbr: { ...p, ...change } });
  const color = (baseColor: string) => patch({ flatColor: baseColor, pbr: { ...p, baseColor } });
  const upload = async (key: 'map' | 'normalMap' | 'roughnessMap', file: File) => {
    setError('');
    try {
      const ref = await uploadTexture(file);
      // the relief of a bundled photo has nothing to do with the user's own picture
      pbr(key === 'map' ? { map: ref, textureSet: undefined, tint: false } : { [key]: ref });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    }
  };
  const hasPhoto = !!(p.textureSet || p.map);
  const hasMaps = hasPhoto || !!(p.normalMap || p.roughnessMap);
  const glass = !!def.transparent;

  return (
    <div data-testid="material-editor" className="flex flex-col gap-1 text-neutral-900 dark:text-neutral-100">
      <div className="mb-1 flex items-center gap-3">
        <MaterialSwatch def={def} className="h-20 w-20 shrink-0" />
        <div className="min-w-0 flex-1">
          <input
            key={def.id}
            data-testid="material-name"
            aria-label="Material name"
            defaultValue={def.name}
            onBlur={(e) => e.target.value.trim() && e.target.value !== def.name && patch({ name: e.target.value.trim() })}
            className="w-full rounded border border-neutral-300 bg-transparent px-1.5 py-1 text-sm dark:border-neutral-600"
          />
          {isBuiltin(def.id) && <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">Built in. Changes are saved to a copy.</p>}
        </div>
      </div>

      <SelectField label="Type" testid="material-category" value={def.category ?? 'other'} options={CATEGORIES.map((c) => ({ value: c, label: cap(c) }))} onChange={(category) => patch({ category: category as MaterialCategory })} />
      <ColorField label="Colour" testid="material-color" value={p.baseColor} onChange={color} />
      <SelectField
        label="Photo"
        testid="material-texture-set"
        value={p.map ? 'own' : p.textureSet ?? ''}
        options={[{ value: '', label: 'None' }, ...(p.map ? [{ value: 'own', label: 'Your image' }] : []), ...TEXTURE_SETS.map((t) => ({ value: t.set, label: t.label }))]}
        onChange={(set) => {
          const t = TEXTURE_SETS.find((x) => x.set === set);
          if (set !== 'own') pbr({ map: undefined, normalMap: undefined, roughnessMap: undefined, textureSet: t?.set, tileSize: t?.tileSize, textureRotation: t?.textureRotation, normalScale: 1 });
        }}
      />
      <div className="my-1 grid grid-cols-3 gap-1.5">
        <TextureSlot label="Colour" testid="upload-map" value={p.map} onFile={(f) => void upload('map', f)} onClear={() => pbr({ map: undefined })} />
        <TextureSlot label="Relief" testid="upload-normal" value={p.normalMap} onFile={(f) => void upload('normalMap', f)} onClear={() => pbr({ normalMap: undefined })} />
        <TextureSlot label="Roughness" testid="upload-roughness" value={p.roughnessMap} onFile={(f) => void upload('roughnessMap', f)} onClear={() => pbr({ roughnessMap: undefined })} />
      </div>
      {error && <p data-testid="material-error" className="text-xs text-red-500">{error}</p>}

      {hasMaps && (
        <>
          <Slider label="Tile size" testid="material-tile" min={0.05} max={4} step={0.05} value={p.tileSize ?? 1} onChange={(tileSize) => pbr({ tileSize })} format={(v) => `${v.toFixed(2)} m`} />
          <Slider label="Rotation" testid="material-rotation" min={0} max={360} step={5} value={p.textureRotation ?? 0} onChange={(textureRotation) => pbr({ textureRotation })} format={(v) => `${v}°`} />
          <Slider label="Relief" testid="material-normal" min={0} max={2} step={0.05} value={p.normalScale ?? 1} onChange={(normalScale) => pbr({ normalScale })} />
        </>
      )}
      {hasPhoto && (
        <label className="flex items-center gap-2 py-0.5 text-xs">
          <input type="checkbox" data-testid="material-tint" checked={!!p.tint} onChange={(e) => pbr({ tint: e.target.checked })} className="accent-sky-500" />
          Tint the photo with the colour
        </label>
      )}
      <Slider label="Roughness" testid="material-roughness" min={0} max={1} step={0.01} value={p.roughness} onChange={(roughness) => pbr({ roughness })} />
      <Slider label="Metal" testid="material-metalness" min={0} max={1} step={0.01} value={p.metalness} onChange={(metalness) => pbr({ metalness })} />
      <Slider label="Lacquer" testid="material-clearcoat" min={0} max={1} step={0.01} value={p.clearcoat ?? 0} onChange={(clearcoat) => pbr({ clearcoat })} />
      <Slider label="Fabric sheen" testid="material-sheen" min={0} max={1} step={0.01} value={p.sheen ?? 0} onChange={(sheen) => pbr({ sheen })} />
      <Slider
        label="See-through"
        testid="material-transmission"
        min={0}
        max={1}
        step={0.01}
        value={glass ? 1 - (def.opacity ?? 0.3) : 0}
        onChange={(v) => patch(v > 0.02 ? { transparent: true, opacity: 1 - v, pbr: { ...p, transmission: 1 } } : { transparent: false, opacity: 1, pbr: { ...p, transmission: 0 } })}
      />
      <Slider
        label="Glow"
        testid="material-emissive"
        min={0}
        max={4}
        step={0.05}
        value={p.emissiveIntensity ?? 0}
        onChange={(emissiveIntensity) => pbr({ emissiveIntensity, emissive: !p.emissive || p.emissive === BLACK ? p.baseColor : p.emissive })}
      />
      {!!p.emissiveIntensity && <ColorField label="Glow colour" testid="material-emissive-color" value={p.emissive ?? p.baseColor} onChange={(emissive) => pbr({ emissive })} />}
    </div>
  );
}

function TextureSlot({ label, value, onFile, onClear, testid }: { label: string; value?: TextureRef; onFile: (f: File) => void; onClear: () => void; testid: string }) {
  const input = useRef<HTMLInputElement>(null);
  const src = useTextureUrl(value);
  return (
    <div className="text-center text-[11px] text-neutral-500 dark:text-neutral-400">
      <div className="relative">
        <button
          type="button"
          title={`Upload ${label.toLowerCase()} image`}
          onClick={() => input.current?.click()}
          className="flex h-14 w-full items-center justify-center overflow-hidden rounded border border-dashed border-neutral-300 hover:border-sky-500 dark:border-neutral-600"
        >
          {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <ImagePlus size={16} />}
        </button>
        {value && (
          <button type="button" aria-label={`Remove ${label.toLowerCase()} image`} onClick={onClear} className="absolute -right-1 -top-1 rounded-full bg-neutral-700 p-0.5 text-white"><X size={10} /></button>
        )}
      </div>
      {label}
      <input
        ref={input}
        data-testid={testid}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          if (e.target.files?.[0]) onFile(e.target.files[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}

function useTextureUrl(ref?: TextureRef): string {
  const [src, setSrc] = useState('');
  const key = ref ? (ref.kind === 'bundled' ? ref.url : ref.assetId) : '';
  useEffect(() => {
    if (!ref) return setSrc('');
    if (ref.kind === 'bundled') return setSrc(ref.url);
    let url = '', live = true;
    void getRepository().getAssetBlob(ref.assetId).then((blob) => {
      if (blob && live) setSrc((url = URL.createObjectURL(blob)));
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key identifies ref
  }, [key]);
  return src;
}
