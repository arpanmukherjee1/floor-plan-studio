import type { FenceRun, MaterialDef, Quality } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { Hedge3D } from './Hedge3D';
import { SolidMesh } from '../mesh/SolidMesh';
import { outdoorTimber } from '../mesh/timber';
import { buildMasonry, buildPicket, buildPosts, buildSlats } from './fenceSolids';

/** Boundary runs, each pickable through userData.ref. */
export function Fences3D({ fences, materials, quality }: { fences: FenceRun[]; materials: MaterialDef[]; quality: Quality }) {
  return (
    <>
      {fences.map((f) =>
        f.points.length < 2 ? null : (
          <group key={f.id} userData={{ ref: { type: 'fence', id: f.id }, surface: 'fence' }}>
            <Fence fence={f} def={findMaterial(materials, f.materialId)} quality={quality} />
          </group>
        ),
      )}
    </>
  );
}

function Fence({ fence, def: raw, quality }: { fence: FenceRun; def?: MaterialDef; quality: Quality }) {
  const def = outdoorTimber(raw);
  const common = { quality, deps: [fence.points, fence.height, raw] };
  switch (fence.style) {
    case 'hedge':
      return <Hedge3D fence={fence} quality={quality} />;
    case 'wall':
      return (
        <>
          <SolidMesh {...common} def={def} build={(b) => buildMasonry(b, fence, 'wall')} />
          <SolidMesh {...common} def={findMaterial([], 'mat.stone.concrete')} build={(b) => buildMasonry(b, fence, 'coping')} />
        </>
      );
    case 'picket':
      return <SolidMesh {...common} def={def} build={(b) => buildPicket(b, fence, def)} />;
    default:
      return (
        <>
          <SolidMesh {...common} def={def} build={(b) => buildSlats(b, fence, def)} />
          <SolidMesh {...common} def={findMaterial([], 'mat.metal.black')} build={(b) => buildPosts(b, fence, 0.06)} />
        </>
      );
  }
}
