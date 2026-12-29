import { useMemo, type DependencyList } from 'react';
import type { MaterialDef, Quality } from '../../types/model';
import { SurfaceMaterial } from '../../render3d/materials';
import { SolidBuilder } from './solid';

/** A mesh whose geometry is described by a SolidBuilder recipe; rebuilt when `deps` change. */
export function SolidMesh({
  build,
  deps,
  def,
  quality,
  castShadow = true,
}: {
  build: (b: SolidBuilder) => void;
  deps: DependencyList;
  def?: MaterialDef;
  quality: Quality;
  castShadow?: boolean;
}) {
  const geometry = useMemo(() => {
    const b = new SolidBuilder();
    build(b);
    return b.empty ? null : b.build();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller lists what `build` reads
  }, deps);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} castShadow={castShadow} receiveShadow>
      <SurfaceMaterial def={def} quality={quality} />
    </mesh>
  );
}
