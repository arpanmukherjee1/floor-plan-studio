import type { FenceRun, MaterialDef, Quality } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { Hedge3D } from './Hedge3D';
import { BoardMesh } from '../mesh/BoardMesh';
import { SolidMesh } from '../mesh/SolidMesh';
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

function Fence({ fence, def, quality }: { fence: FenceRun; def?: MaterialDef; quality: Quality }) {
  const common = { quality, deps: [fence.points, fence.height] };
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
      return <BoardMesh {...common} def={def} build={(board, r) => buildPicket(board, r, fence)} />;
    default:
      return (
        <>
          <BoardMesh {...common} def={def} build={(board, r) => buildSlats(board, r, fence)} />
          <SolidMesh {...common} def={findMaterial([], 'mat.metal.black')} build={(b) => buildPosts(b, fence, 0.06)} />
        </>
      );
  }
}
