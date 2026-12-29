import type { MaterialDef, Quality } from '../../types/model';
import { getMaterial } from './materialFactory';

/** Attach a project material to the parent mesh. Geometry must carry metric UVs (metricBoxUV). */
export function SurfaceMaterial({ def, quality, double }: { def?: MaterialDef; quality: Quality; double?: boolean }) {
  return <primitive object={getMaterial(def, quality, double)} attach="material" />;
}
