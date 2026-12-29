import { findMaterial } from '../../catalog/materials';
import type { MaterialDef } from '../../types/model';

/** v3: beds may name their planting (optional, nothing to fill in). White Brick swaps a stained scan for a clean one. */
export function toV3(p: Record<string, unknown>): Record<string, unknown> {
  const materials = (p.materials as MaterialDef[] | undefined) ?? [];
  // only as shipped: a version the user has edited stays
  const old = (m: MaterialDef) => m.id === 'mat.brick.white' && m.pbr?.textureSet === 'white_bricks';
  return { ...p, materials: materials.map((m) => (old(m) ? structuredClone(findMaterial([], m.id)!) : m)) };
}
