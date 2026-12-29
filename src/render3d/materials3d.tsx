import { DoubleSide } from 'three';
import type { MaterialCategory, MaterialDef, Quality } from '../types/model';
import { getCategoryTexture, getGeneratedTexture } from './proceduralTextures';

/** Surface material driven by a MaterialDef, switching between realistic (PBR) and flat. */
export function SurfaceMaterial({
  def,
  quality,
  double,
}: {
  def?: MaterialDef;
  quality: Quality;
  double?: boolean;
}) {
  const color = def ? (quality === 'realistic' ? def.pbr?.baseColor ?? def.flatColor : def.flatColor) : '#c8ccd2';
  const transparent = def?.transparent ?? false;
  const opacity = def?.opacity ?? 1;
  const side = double ? DoubleSide : undefined;
  if (quality === 'flat') {
    return <meshBasicMaterial color={color} transparent={transparent} opacity={opacity} side={side} />;
  }
  // Opaque surfaces get procedural grain/grout/weave + matching normal & roughness; transparent
  // (glass) and texture-less categories (metal) fall back to plain tinted PBR.
  const gen = def && !transparent ? getGeneratedTexture(def) : null;
  return (
    <meshStandardMaterial
      color={gen ? '#ffffff' : color}
      map={gen?.map}
      normalMap={gen?.normalMap}
      normalScale={gen?.normalMap ? [gen.normalScale, gen.normalScale] : undefined}
      roughnessMap={gen?.roughnessMap}
      roughness={gen?.roughnessMap ? 1 : def?.pbr?.roughness ?? 0.85}
      metalness={def?.pbr?.metalness ?? 0}
      transparent={transparent}
      opacity={opacity}
      side={side}
    />
  );
}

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
