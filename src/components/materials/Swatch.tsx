// Material preview tile: the real texture photo, tinted where the 3D material is tinted.
import { useEffect, useState, type CSSProperties } from 'react';
import { getRepository } from '../../persistence/repo';
import type { MaterialDef } from '../../types/model';

/** Small previews made by scripts/make-swatches.mjs; the full photo is several MB. */
const setImage = (set: string, file: 'swatch' | 'relief') => `url("${import.meta.env.BASE_URL}assets/textures/${set}/${file}.jpg")`;

/** Metals, lacquer and glass have no photo: a gradient hints at how they catch light. */
function sheen(m: MaterialDef): string | undefined {
  if (m.category === 'metal') return 'linear-gradient(135deg, rgba(255,255,255,.55), rgba(255,255,255,0) 40%, rgba(0,0,0,.25) 65%, rgba(255,255,255,.35))';
  if (m.pbr?.clearcoat || m.category === 'glass') return 'linear-gradient(135deg, rgba(255,255,255,.7) 0 12%, rgba(255,255,255,0) 40%, rgba(0,0,0,.12))';
  return undefined;
}

export function swatchStyle(m: MaterialDef | undefined, uploadedUrl?: string): CSSProperties {
  if (!m) return { background: 'repeating-linear-gradient(45deg, var(--field) 0 4px, var(--line) 4px 5px)' };
  const base = m.pbr?.baseColor ?? m.flatColor;
  if (uploadedUrl) return { backgroundImage: `url("${uploadedUrl}")`, backgroundSize: 'cover' };
  const set = m.pbr?.textureSet;
  if (set && m.category !== 'paint')
    return {
      backgroundColor: base,
      backgroundImage: setImage(set, m.pbr?.tint ? 'relief' : 'swatch'),
      backgroundSize: 'cover',
      backgroundBlendMode: m.pbr?.tint ? 'soft-light' : 'normal',
    };
  return { backgroundColor: base, backgroundImage: sheen(m) };
}

/** Object URL of a texture the user uploaded. */
function useUploadedUrl(m: MaterialDef | undefined): string | undefined {
  const map = m?.pbr?.map;
  const assetId = map?.kind === 'uploaded' ? map.assetId : undefined;
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!assetId) return setUrl(undefined);
    let made: string | undefined;
    let live = true;
    void getRepository()
      .getAssetBlob(assetId)
      .then((blob) => {
        if (blob && live) setUrl((made = URL.createObjectURL(blob)));
      });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [assetId]);
  return url;
}

export function Swatch({ material, className = '' }: { material: MaterialDef | undefined; className?: string }) {
  const url = useUploadedUrl(material);
  return <span aria-hidden className={`block rounded-md ring-1 ring-inset ring-black/10 dark:ring-white/10 ${className}`} style={swatchStyle(material, url)} />;
}
