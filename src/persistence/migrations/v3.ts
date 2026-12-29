import { findMaterial } from '../../catalog/materials';
import { mountLift, NOMINAL_CEILING } from '../../objects/bounds';
import type { CustomObject, Floor, MaterialDef } from '../../types/model';

/**
 * v3: custom wall and ceiling objects hang at their own height, and transform.y is added to it (as for catalog
 * items). Before, y was the whole height: take the hanging height off so raised objects stay where they were.
 * y = 0 meant "never raised", lying on the floor; those move up to where they belong.
 * White Brick swaps a stained scan for a clean one.
 * Also new, all optional: groups, texture placement and wrinkles of parts; the planting of beds.
 */
export function toV3(p: Record<string, unknown>): Record<string, unknown> {
  const objects = (p.customObjects ?? []) as CustomObject[];
  const floors = (p.building as { floors?: Floor[] } | undefined)?.floors ?? [];
  for (const floor of floors)
    for (const { source, transform } of floor.items ?? []) {
      const object = source?.kind === 'custom' && objects.find((o) => o.id === source.customObjectId);
      if (!object || !object.parts?.length || !transform.position.y) continue;
      const underCeiling = object.mount === 'ceiling' ? floor.height - NOMINAL_CEILING : 0;
      transform.position.y -= mountLift(object) + underCeiling;
    }
  const materials = (p.materials ?? []) as MaterialDef[];
  // only as shipped: a version the user has edited stays
  const oldBrick = (m: MaterialDef) => m.id === 'mat.brick.white' && m.pbr?.textureSet === 'white_bricks';
  return { ...p, materials: materials.map((m) => (oldBrick(m) ? structuredClone(findMaterial([], m.id)!) : m)) };
}
