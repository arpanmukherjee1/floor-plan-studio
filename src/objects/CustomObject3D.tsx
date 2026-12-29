import type { CustomObject, Id, MaterialDef, Quality } from '../types/model';

export interface CustomObject3DProps {
  object: CustomObject;
  materials: MaterialDef[];
  quality: Quality;
  /** part id -> material id, from the placed item's materialOverrides */
  overrides?: Record<string, Id>;
}

/** Renders a custom object at its own origin (floor centre). Used by Items3D and the studio viewport. */
export function CustomObject3D(_props: CustomObject3DProps) {
  return null;
}
