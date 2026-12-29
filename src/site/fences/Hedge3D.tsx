import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { FenceRun, MaterialDef, Quality, Vec2 } from '../../types/model';
import { dist, lerp } from '../../geometry/vec';
import { GROUND_Y } from '../constants';
import { between, seeded, type Random } from '../geometry/random';
import { SolidMesh } from '../mesh/SolidMesh';
import { foliageMaterial } from '../planting/foliageMaterial';
import { hedgeSprig } from '../planting/plantGeometry';

const HALF = 0.24; // m, half the hedge's depth
const PER_M2 = 190;
const CHUNK = 3; // m, stretches that choose their level of detail on their own
const CLOSE = 4; // m
const UP = new Vector3(0, 1, 0);

/** Shaded inside of the hedge, seen only between the leaves. */
const CORE: MaterialDef = {
  id: 'site.hedge',
  name: 'Hedge core',
  kind: 'pbr',
  flatColor: '#3d5a2c',
  pbr: { baseColor: '#1e2b12', roughness: 1, metalness: 0 },
};

let sprigs: { near: BufferGeometry; far: BufferGeometry } | null = null;
function sprig() {
  if (!sprigs) {
    const b = hedgeSprig();
    sprigs = { near: b.build(), far: b.build(3) };
  }
  return sprigs;
}

/** Clipped hedge: a dark core covered with sprigs that point out of every face. */
export function Hedge3D({ fence, quality }: { fence: FenceRun; quality: Quality }) {
  const chunks = useMemo(() => buildChunks(fence, quality), [fence, quality]);
  useEffect(() => () => chunks.forEach((c) => c.dispose()), [chunks]);
  useFrame(({ camera }) => {
    for (const c of chunks) {
      const { center, radius } = c.boundingSphere!;
      c.geometry = center.distanceTo(camera.position) - radius < CLOSE ? sprig().near : sprig().far;
    }
  });
  return (
    <>
      {chunks.map((c) => (
        <primitive key={c.uuid} object={c} />
      ))}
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

function buildChunks(fence: FenceRun, quality: Quality): InstancedMesh[] {
  const r = seeded('hedge');
  const out: InstancedMesh[] = [];
  for (let i = 0; i + 1 < fence.points.length; i++) {
    const [a, b] = [fence.points[i], fence.points[i + 1]];
    const l = dist(a, b);
    if (l < 0.05) continue;
    // both ends reach over the corner, so runs close up
    const from = lerp(a, b, -HALF / l);
    const to = lerp(a, b, 1 + HALF / l);
    const n = Math.max(1, Math.round((l + 2 * HALF) / CHUNK));
    for (let k = 0; k < n; k++) out.push(chunk(lerp(from, to, k / n), lerp(from, to, (k + 1) / n), fence.height, [k === 0, k === n - 1], quality, r));
  }
  return out;
}

function chunk(a: Vec2, b: Vec2, height: number, ends: [boolean, boolean], quality: Quality, r: Random): InstancedMesh {
  const matrices: Matrix4[] = [];
  const q = new Quaternion();
  const spin = new Quaternion();
  const l = dist(a, b);
  const h = height - 0.05;
  const d = new Vector3((b.x - a.x) / l, 0, (b.y - a.y) / l);
  const s = new Vector3(-d.z, 0, d.x);
  const add = (t: number, y: number, across: number, n: Vector3) => {
    const p = new Vector3(a.x, GROUND_Y + y, a.y).addScaledVector(d, t).addScaledVector(s, across);
    const tilt = n.clone().add(new Vector3(between(r, -0.35, 0.35), between(r, -0.2, 0.4), between(r, -0.35, 0.35))).normalize();
    q.setFromUnitVectors(UP, tilt).multiply(spin.setFromAxisAngle(UP, r() * 6.28));
    const wave = 0.02 * Math.sin(p.x * 5 + p.y * 7) * Math.cos(p.z * 6);
    matrices.push(new Matrix4().compose(p.addScaledVector(n, between(r, -0.03, 0.02) + wave), q, new Vector3().setScalar(between(r, 1, 1.4))));
  };
  /** Covers a w by h face: one sprig per cell of a jittered grid, so no bare patches are left. */
  const cover = (w: number, h: number, one: (x: number, y: number) => void) => {
    const nx = Math.ceil(w * Math.sqrt(PER_M2));
    const ny = Math.ceil(h * Math.sqrt(PER_M2));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) one(((i + r()) / nx) * w, ((j + r()) / ny) * h);
  };
  for (const side of [1, -1]) {
    const n = s.clone().multiplyScalar(side);
    cover(l, h, (t, y) => add(t, y, side * HALF, n));
  }
  cover(l, 2 * HALF, (t, z) => add(t, h, z - HALF, UP));
  ends.forEach((open, end) => {
    const n = d.clone().multiplyScalar(end ? 1 : -1);
    if (open) cover(2 * HALF, h, (z, y) => add(end * l, y, z - HALF, n));
  });

  const m = new InstancedMesh(sprig().far, foliageMaterial(quality), matrices.length);
  matrices.forEach((x, i) => {
    m.setMatrixAt(i, x);
    const k = between(r, 0.78, 1.18);
    m.setColorAt(i, new Color(k * between(r, 0.92, 1.12), k, k * 0.95));
  });
  m.castShadow = m.receiveShadow = true;
  m.raycast = () => {}; // the core takes the click
  m.computeBoundingSphere();
  return m;
}
