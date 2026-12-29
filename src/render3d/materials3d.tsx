import type { MaterialCategory, Quality } from '../types/model';
import { getCategoryTexture } from './proceduralTextures';

export { SurfaceMaterial } from './materials';

/** Plain colored material (used by furniture primitives). Optionally self-illuminating (lamp shades). */
export function ColorMaterial({
  color,
  quality,
  emissiveIntensity,
  roughness,
  metalness,
  tex,
}: {
  color: string;
  quality: Quality;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
  tex?: MaterialCategory; // optional procedural surface (e.g. fabric weave on upholstery)
}) {
  if (quality === 'flat') return <meshBasicMaterial color={color} />;
  const gen = tex && !emissiveIntensity ? getCategoryTexture(tex, color) : null;
  return (
    <meshStandardMaterial
      color={gen ? '#ffffff' : color}
      map={gen?.map}
      normalMap={gen?.normalMap}
      normalScale={gen?.normalMap ? [gen.normalScale, gen.normalScale] : undefined}
      roughnessMap={gen?.roughnessMap}
      roughness={gen?.roughnessMap ? 1 : roughness ?? 0.8}
      metalness={metalness ?? 0.05}
      emissive={emissiveIntensity ? color : '#000000'}
      emissiveIntensity={emissiveIntensity ?? 0}
    />
  );
}
