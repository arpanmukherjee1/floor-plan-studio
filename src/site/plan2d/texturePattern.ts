import { useEffect, useState } from 'react';
import type { MaterialDef } from '../../types/model';

/** Small tiles of the bundled texture scans for the plan. Plain images: three.js must stay out of 2D. */

const PX_PER_M = 96;
const cache = new Map<string, Promise<HTMLCanvasElement>>();

/** Pattern canvas plus the scale that makes one repeat its real size in metres; null until loaded. */
export function useTexturePattern(def?: MaterialDef): { image: HTMLImageElement; scale: number } | null {
  const [tile, setTile] = useState<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  // the grass scan is brown; lawns are drawn in flat colour instead
  const set = def?.pbr?.textureSet === 'leafy_grass' ? undefined : def?.pbr?.textureSet;
  const size = def?.pbr?.tileSize ?? 1;
  const tint = def?.pbr?.tint ? def.pbr.baseColor : '';
  const key = set ? `${set}|${size}|${tint}` : '';
  useEffect(() => {
    if (!set) return;
    let live = true;
    if (!cache.has(key)) cache.set(key, load(set, size, tint));
    void cache.get(key)!.then((canvas) => live && setTile({ key, canvas }), () => {});
    return () => void (live = false);
  }, [key, set, size, tint]);
  if (!tile || tile.key !== key) return null;
  // Konva draws canvases as patterns too, its types only admit images
  return { image: tile.canvas as unknown as HTMLImageElement, scale: size / tile.canvas.width };
}

async function load(set: string, size: number, tint: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = `${import.meta.env.BASE_URL}assets/textures/${set}/diff.jpg`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(512, Math.round(size * PX_PER_M));
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if (tint) {
    ctx.globalCompositeOperation = 'color';
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.5; // stained scans are darker than the tint
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas;
}
