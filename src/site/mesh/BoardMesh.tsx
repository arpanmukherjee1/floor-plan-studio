import { useMemo, type DependencyList } from 'react';
import type { MaterialDef, Quality } from '../../types/model';
import { SurfaceMaterial } from '../../render3d/materials';
import { seeded, type Random } from '../geometry/random';
import { SolidBuilder } from './solid';
import { boardTones, outdoorTimber } from './timber';

/**
 * Many boards of one wood. `build` asks `board()` for a builder per board and gets one of a few tones,
 * so neighbours differ like real timber. `r` is repeatable randomness for shifting the grain.
 */
export function BoardMesh({ build, deps, def, quality }: { build: (board: () => SolidBuilder, r: Random) => void; deps: DependencyList; def?: MaterialDef; quality: Quality }) {
  const tones = useMemo(() => boardTones(outdoorTimber(def)), [def]);
  const geometries = useMemo(() => {
    const builders = tones.map(() => new SolidBuilder());
    const r = seeded('boards');
    build(() => builders[Math.floor(r() * builders.length)], r);
    return builders.map((b) => (b.empty ? null : b.build()));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller lists what `build` reads
  }, [tones, ...deps]);
  return geometries.map(
    (geometry, i) =>
      geometry && (
        <mesh key={i} geometry={geometry} castShadow receiveShadow>
          <SurfaceMaterial def={tones[i]} quality={quality} />
        </mesh>
      ),
  );
}
