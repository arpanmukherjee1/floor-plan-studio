import type { EntityRef, Floor, Site, StructuralMember } from '../types/model';

const KINDS: Record<StructuralMember['kind'], string> = {
  column: 'Column', beam: 'Beam', truss: 'Truss', purlin: 'Purlin', brace: 'Brace', footing: 'Footing', stripFooting: 'Strip footing', step: 'Terrace',
};

export const memberName = (m: StructuralMember): string => m.label ?? KINDS[m.kind];
export const kindName = (k: StructuralMember['kind']): string => KINDS[k];

export function structureLabel(doc: { site: Site }, floor: Floor | undefined, ref: EntityRef): string | undefined {
  if (ref.type === 'member') {
    const m = floor?.structure?.find((x) => x.id === ref.id);
    return m && memberName(m);
  }
  return ref.type === 'marking' ? doc.site.markings?.find((x) => x.id === ref.id)?.name : undefined;
}
