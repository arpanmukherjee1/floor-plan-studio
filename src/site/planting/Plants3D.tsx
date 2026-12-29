import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Quality } from '../../types/model';
import { seeded } from '../geometry/random';
import { plantParts, type PlantPart } from './plants';
import type { Plant, PlantKind } from './plantingPlan';

/** Draws a list of plants, one instanced mesh per kind and part. */

const Y = new Vector3(0, 1, 0);
const CLOSE = 9; // m, nearer than this plants show every leaf
/** Low perennials skip the shadow pass; it would cost more than it shows. */
const CASTS_SHADOW: PlantKind[] = ['maple', 'olive', 'laurel', 'photinia', 'box'];

export function Plants3D({ plants, y, quality }: { plants: Plant[]; y: number; quality: Quality }) {
  const kinds = useMemo(() => {
    const m = new Map<PlantKind, Plant[]>();
    for (const p of plants) m.set(p.kind, [...(m.get(p.kind) ?? []), p]);
    return [...m];
  }, [plants]);
  return (
    <>
      {kinds.map(([kind, list]) => (
        <PlantKindMeshes key={kind} kind={kind} plants={list} y={y} quality={quality} />
      ))}
    </>
  );
}

function PlantKindMeshes({ kind, plants, y, quality }: { kind: PlantKind; plants: Plant[]; y: number; quality: Quality }) {
  const parts = plantParts(kind);
  return (
    <>
      {parts.map((part, i) => (
        <InstancedPlants key={i} part={part} plants={plants} y={y} quality={quality} shadows={CASTS_SHADOW.includes(kind)} />
      ))}
    </>
  );
}

export function InstancedPlants({
  part,
  plants,
  y,
  quality,
  shadows = true,
  haze = 0,
}: {
  part: PlantPart;
  plants: Pick<Plant, 'x' | 'y' | 'turn' | 'scale'>[];
  y: number;
  quality: Quality;
  shadows?: boolean;
  /** 0..1, how much air lies between: far plants turn paler and bluer. */
  haze?: number;
}) {
  const mesh = useMemo(() => {
    const m = new InstancedMesh(part.geometry, part.material(quality), plants.length);
    const matrix = new Matrix4();
    const q = new Quaternion();
    const r = seeded(plants.length);
    plants.forEach((p, i) => {
      matrix.compose(new Vector3(p.x, y, p.y), q.setFromAxisAngle(Y, p.turn), new Vector3().setScalar(p.scale));
      m.setMatrixAt(i, matrix);
      const k = 0.88 + r() * 0.24;
      m.setColorAt(i, new Color(k * (0.97 + r() * 0.08) + haze * 0.5, k + haze * 0.55, k * 0.98 + haze * 2));
    });
    m.userData.lod = true;
    m.castShadow = shadows;
    m.receiveShadow = true;
    m.raycast = () => {}; // too many leaves to test; the bed or hedge body takes the click
    m.computeBoundingSphere();
    m.userData.light = part.far; // for the GLB export
    return m;
  }, [part, plants, y, quality, shadows, haze]);
  useEffect(() => () => void mesh.dispose(), [mesh]);
  useFrame(({ camera }) => {
    const { center, radius } = mesh.boundingSphere!;
    if (part.far) mesh.geometry = center.distanceTo(camera.position) - radius < CLOSE ? part.geometry : part.far;
  });
  return <primitive object={mesh} />;
}
