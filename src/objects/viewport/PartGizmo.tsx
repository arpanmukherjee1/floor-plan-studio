import { useEffect, useMemo, useRef } from 'react';
import { TransformControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { CustomPart, Vec3 } from '../../types/model';
import { useProjectStore } from '../../state/projectStore';
import { partsExtents } from '../bounds';
import { editSelected, selectedParts } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';

const DEG = Math.PI / 180;
const vec = (v: Vec3) => new Vector3(v.x, v.y, v.z);
const plain = (v: { x: number; y: number; z: number }): Vec3 => ({ x: v.x, y: v.y, z: v.z });

/** Move / rotate / scale handles for the selected parts. Works on a proxy; parts follow from their start state. */
export function PartGizmo({ parts }: { parts: CustomPart[] }) {
  const { gizmo, snap, snapStep } = useStudioStore();
  const invalidate = useThree((s) => s.invalidate);
  const proxy = useMemo(() => new Object3D(), []);
  const drag = useRef<{ parts: CustomPart[]; inverse: Matrix4 } | null>(null);

  useEffect(() => {
    if (drag.current || !parts.length) return;
    if (parts.length === 1) {
      proxy.position.copy(vec(parts[0].position));
      proxy.rotation.set(parts[0].rotation.x, parts[0].rotation.y, parts[0].rotation.z);
    } else {
      const { min, max } = partsExtents(parts);
      proxy.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
      proxy.rotation.set(0, 0, 0);
    }
    proxy.scale.set(1, 1, 1);
    proxy.updateMatrix();
    invalidate();
  }, [parts, proxy, invalidate]);

  if (!parts.length || gizmo === 'select') return null;

  const start = () => {
    useProjectStore.getState().beginHistoryGroup();
    proxy.updateMatrix();
    drag.current = { parts: selectedParts(), inverse: proxy.matrix.clone().invert() };
  };
  const stop = () => {
    drag.current = null;
    useProjectStore.getState().endHistoryGroup();
    proxy.scale.set(1, 1, 1);
  };
  const change = () => {
    const d = drag.current;
    if (!d) return;
    proxy.updateMatrix();
    const delta = proxy.matrix.clone().multiply(d.inverse);
    editSelected(() => d.parts.map((p) => (gizmo === 'scale' ? scaled(p, proxy.scale, proxy.position, d.parts.length > 1) : moved(p, delta))));
  };

  return (
    <>
      <primitive object={proxy} />
      <TransformControls
        object={proxy}
        mode={gizmo}
        space={gizmo === 'translate' || parts.length > 1 ? 'world' : 'local'}
        size={0.7}
        translationSnap={snap ? snapStep : null}
        rotationSnap={snap ? 5 * DEG : null}
        scaleSnap={snap ? 0.05 : null}
        onMouseDown={start}
        onMouseUp={stop}
        onObjectChange={change}
      />
    </>
  );
}

function moved(p: CustomPart, delta: Matrix4): CustomPart {
  const m = new Matrix4().compose(vec(p.position), new Quaternion().setFromEuler(new Euler(p.rotation.x, p.rotation.y, p.rotation.z)), new Vector3(1, 1, 1));
  const position = new Vector3(), q = new Quaternion();
  delta.clone().multiply(m).decompose(position, q, new Vector3());
  return { ...p, position: plain(position), rotation: plain(new Euler().setFromQuaternion(q)) };
}

/** Scaling changes `size`, never a transform scale, so bevels and texture sizes stay true. */
function scaled(p: CustomPart, s: Vector3, pivot: Vector3, group: boolean): CustomPart {
  const k = new Vector3(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z));
  if (!group) return { ...p, size: { x: Math.max(0.001, p.size.x * k.x), y: Math.max(0.001, p.size.y * k.y), z: Math.max(0.001, p.size.z * k.z) } };
  const e = new Euler(p.rotation.x, p.rotation.y, p.rotation.z);
  const along = (x: number, y: number, z: number) => new Vector3(x, y, z).applyEuler(e).multiply(k).length();
  return {
    ...p,
    size: { x: p.size.x * along(1, 0, 0), y: p.size.y * along(0, 1, 0), z: p.size.z * along(0, 0, 1) },
    position: plain(vec(p.position).sub(pivot).multiply(k).add(pivot)),
  };
}
