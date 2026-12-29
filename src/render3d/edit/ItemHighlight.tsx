import { useRef, useState, type RefObject } from 'react';
import { DoubleSide, type Group, type Mesh, type Object3D } from 'three';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import type { Id } from '../../types/model';
import { useEditStore } from './editStore';
import { ACCENT, WARNING } from './helperStyle';
import { findByRef, isAttached, measure, type Extent } from './sceneRefs';

type V3 = [number, number, number];

/** The 12 edges of a box as line segments. */
function edges(e: Extent): V3[] {
  const pad = 0.015;
  const [x0, x1] = [e.cx - e.w / 2 - pad, e.cx + e.w / 2 + pad];
  const [y0, y1] = [e.bottom, e.bottom + e.h + pad];
  const [z0, z1] = [e.cz - e.d / 2 - pad, e.cz + e.d / 2 + pad];
  const out: V3[] = [];
  for (const y of [y0, y1]) out.push([x0, y, z0], [x1, y, z0], [x1, y, z0], [x1, y, z1], [x1, y, z1], [x0, y, z1], [x0, y, z1], [x0, y, z0]);
  for (const x of [x0, x1]) for (const z of [z0, z1]) out.push([x, y0, z], [x, y1, z]);
  return out;
}

export const sameExtent = (a: Extent | null, b: Extent | null) => !!a && !!b && (Object.keys(a) as (keyof Extent)[]).every((k) => Math.abs(a[k] - b[k]) < 1e-3);

/** Box edges; `strong` also shows them faintly through whatever is in front. */
export function BoxOutline({ extent, color, strong }: { extent: Extent; color: string; strong?: boolean }) {
  const points = edges(extent);
  return (
    <>
      <Line segments points={points} color={color} lineWidth={strong ? 2 : 1.25} transparent opacity={strong ? 1 : 0.7} toneMapped={false} />
      {strong && <Line segments points={points} color={color} lineWidth={1} transparent opacity={0.25} depthTest={false} toneMapped={false} />}
    </>
  );
}

/** Outline around an item that follows it while it moves, with a turning ring when it is selected. */
export function ItemHighlight({ root, id, selected, locked, ringRef }: { root: Object3D; id: Id; selected?: boolean; locked?: boolean; ringRef?: RefObject<Mesh | null> }) {
  const group = useRef<Group>(null);
  const target = useRef<Object3D | null>(null);
  const frames = useRef(0);
  const [extent, setExtent] = useState<Extent | null>(null);
  const blocked = useEditStore((s) => s.blocked);
  const color = selected && blocked ? WARNING : ACCENT;

  useFrame(() => {
    if (!target.current || !isAttached(target.current, root)) {
      target.current = findByRef(root, { type: 'item', id });
      frames.current = 0;
    }
    const o = target.current;
    if (!o || !group.current) return;
    group.current.position.copy(o.position);
    group.current.rotation.copy(o.rotation);
    // models stream in and sizes get edited, so look again now and then
    if (frames.current++ % 20 === 0) {
      const next = measure(o);
      if (!sameExtent(next, extent)) setExtent(next);
    }
  });

  const radius = extent ? Math.hypot(extent.w, extent.d) / 2 + 0.12 : 0;
  return (
    <group ref={group} userData={{ helper: true }}>
      {extent && (
        <>
          <BoxOutline extent={extent} color={color} strong={selected} />
          {selected && !locked && ringRef && (
            <group position={[extent.cx, extent.bottom + 0.03, extent.cz]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
                <ringGeometry args={[radius - 0.012, radius + 0.012, 72]} />
                <meshBasicMaterial color={color} transparent opacity={0.65} side={DoubleSide} depthWrite={false} toneMapped={false} />
              </mesh>
              {/* knob on the front side: shows which way the item faces and is the handle to turn it */}
              <mesh position={[0, 0, radius]} renderOrder={7}>
                <sphereGeometry args={[0.055, 20, 14]} />
                <meshBasicMaterial color="#ffffff" depthTest={false} transparent toneMapped={false} />
              </mesh>
              <mesh position={[0, 0, radius]} renderOrder={8}>
                <sphereGeometry args={[0.038, 20, 14]} />
                <meshBasicMaterial color={color} depthTest={false} transparent toneMapped={false} />
              </mesh>
              {/* wider invisible band to grab */}
              <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[radius - 0.05, radius + 0.09, 48]} />
                <meshBasicMaterial transparent opacity={0} side={DoubleSide} depthWrite={false} />
              </mesh>
            </group>
          )}
        </>
      )}
    </group>
  );
}
