import { useEffect, useMemo } from 'react';
import { Color, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { FenceRun, MaterialDef, Quality } from '../../types/model';
import { GROUND_Y } from '../constants';
import { between, seeded } from '../geometry/random';
import { SolidMesh } from '../mesh/SolidMesh';
import { foliageMaterial } from '../planting/foliageMaterial';
import { hedgeSprig } from '../planting/plantGeometry';

const HALF = 0.24; // m, half the hedge's depth
const PER_M2 = 125;
const UP = new Vector3(0, 1, 0);

const CORE: MaterialDef = {
  id: 'site.hedge',
  name: 'Hedge core',
  kind: 'pbr',
  flatColor: '#3d5a2c',
  pbr: { baseColor: '#3d5726', roughness: 1, metalness: 0 },
};

let sprig: ReturnType<typeof hedgeSprig> | null = null;

/** Clipped hedge: a dark core covered with sprigs that point out of every face. */
export function Hedge3D({ fence, quality }: { fence: FenceRun; quality: Quality }) {
  const leaves = useMemo(() => {
    const r = seeded('hedge');
    const matrices: Matrix4[] = [];
    const top = GROUND_Y + fence.height - 0.05;
    const q = new Quaternion();
    const spin = new Quaternion();
    const add = (p: Vector3, n: Vector3) => {
      const tilt = n.clone().add(new Vector3(between(r, -0.35, 0.35), between(r, -0.2, 0.4), between(r, -0.35, 0.35))).normalize();
      q.setFromUnitVectors(UP, tilt).multiply(spin.setFromAxisAngle(UP, r() * 6.28));
      const wave = 0.018 * Math.sin(p.x * 5 + p.y * 7) * Math.cos(p.z * 6);
      matrices.push(new Matrix4().compose(p.addScaledVector(n, between(r, -0.025, 0.02) + wave), q, new Vector3().setScalar(between(r, 1, 1.45))));
    };
    for (let i = 0; i + 1 < fence.points.length; i++) {
      const a = fence.points[i];
      const b = fence.points[i + 1];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l < 0.05) continue;
      const d = new Vector3((b.x - a.x) / l, 0, (b.y - a.y) / l);
      const s = new Vector3(-d.z, 0, d.x);
      const long = l + 2 * HALF;
      const at = (t: number, y: number, side: number) => new Vector3(a.x, y, a.y).addScaledVector(d, t - HALF).addScaledVector(s, side);
      const h = top - GROUND_Y;
      for (let k = 0; k < long * h * PER_M2; k++)
        for (const side of [1, -1]) add(at(r() * long, GROUND_Y + r() * h, side * HALF), s.clone().multiplyScalar(side));
      for (let k = 0; k < long * 2 * HALF * PER_M2; k++) add(at(r() * long, top, between(r, -HALF, HALF)), UP.clone());
      for (let k = 0; k < h * 2 * HALF * PER_M2; k++)
        for (const end of [0, 1]) add(at(end * long, GROUND_Y + r() * h, between(r, -HALF, HALF)), d.clone().multiplyScalar(end ? 1 : -1));
    }
    const m = new InstancedMesh((sprig ??= hedgeSprig()), foliageMaterial(quality), matrices.length);
    matrices.forEach((x, i) => {
      m.setMatrixAt(i, x);
      const k = between(r, 0.8, 1.15);
      m.setColorAt(i, new Color(k * between(r, 0.92, 1.1), k, k * 0.95));
    });
    m.castShadow = m.receiveShadow = true;
    m.raycast = () => {}; // the core takes the click
    return m;
  }, [fence.points, fence.height, quality]);
  useEffect(() => () => void leaves.dispose(), [leaves]);
  return (
    <>
      <primitive object={leaves} />
      <SolidMesh
        def={CORE}
        quality={quality}
        deps={[fence.points, fence.height]}
        build={(b) => {
          for (let i = 0; i + 1 < fence.points.length; i++)
            b.beam(fence.points[i], fence.points[i + 1], HALF * 1.8, GROUND_Y - 0.05, GROUND_Y + fence.height - 0.09);
        }}
      />
    </>
  );
}
