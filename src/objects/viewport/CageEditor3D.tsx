import { useEffect, useMemo, useRef } from 'react';
import { TransformControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { BufferAttribute, BufferGeometry, Euler, Matrix4, Object3D, Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import type { CustomPart } from '../../types/model';
import { useProjectStore } from '../../state/projectStore';
import { cageOf, type EditCage } from '../geometry/cage';
import { allEdges, centerOf, mapVertices, selectedVertices } from '../geometry/cageOps';
import { triangulate } from '../geometry/triangulate';
import { saveCage } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';
import { edgeLoop, pickCage } from './cagePick';

const BLUE = '#0ea5e9', AMBER = '#f59e0b';

/** Mesh cage overlay: click to select vertices, edges or faces, drag the gizmo to move them. */
export function CageEditor3D({ part }: { part: CustomPart }) {
  const { cageMode, cageSelection, gizmo, snap, snapStep } = useStudioStore();
  const { camera, gl, invalidate, controls } = useThree();
  const cage = useMemo(() => cageOf(part), [part]);
  const gizmoRef = useRef<{ axis: string | null }>(null);
  const matrix = useMemo(() => partMatrix(part), [part]);

  // picking on the canvas itself, so it also works through the subdivided surface
  useEffect(() => {
    const el = gl.domElement;
    let down = { x: 0, y: 0, free: false };
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY, free: !gizmoRef.current?.axis });
    const onUp = (e: PointerEvent) => {
      if (e.button !== 0 || !down.free || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const caster = new Raycaster();
      caster.setFromCamera(new Vector2((x / r.width) * 2 - 1, 1 - (y / r.height) * 2), camera);
      const hit = pickCage(cage, cageMode, {
        camera, width: r.width, height: r.height, x, y,
        toWorld: (p) => p.applyMatrix4(matrix),
        ray: caster.ray.clone().applyMatrix4(matrix.clone().invert()),
      });
      const add = e.shiftKey || e.ctrlKey || e.metaKey;
      const picked = hit ? (cageMode === 'edge' && e.altKey ? edgeLoop(cage, hit) : [hit]) : [];
      const next = new Set(add ? cageSelection : []);
      for (const k of picked) if (add && next.has(k)) next.delete(k); else next.add(k);
      useStudioStore.getState().set({ cageSelection: next });
    };
    el.addEventListener('pointerdown', onDown, true);
    el.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown, true);
      el.removeEventListener('pointerup', onUp);
    };
  }, [cage, cageMode, cageSelection, camera, gl, matrix]);

  const lines = useMemo(() => {
    const selected = new Set(cageMode === 'edge' ? cageSelection : []);
    const pick = (fn: (k: string) => boolean) => lineGeometry(cage, allEdges(cage).filter(fn));
    return { plain: pick((k) => !selected.has(k) && !cage.creases.has(k)), crease: pick((k) => !selected.has(k) && cage.creases.has(k)), on: pick((k) => selected.has(k)) };
  }, [cage, cageMode, cageSelection]);
  const points = useMemo(() => {
    const on = (v: number) => cageMode === 'vertex' && cageSelection.has(String(v));
    const ids = Array.from({ length: cage.positions.length / 3 }, (_, v) => v);
    return { off: pointGeometry(cage, ids.filter((v) => !on(v))), on: pointGeometry(cage, ids.filter(on)) };
  }, [cage, cageMode, cageSelection]);
  const faces = useMemo(() => {
    const list = cageMode === 'face' ? cage.faces.filter((_, i) => cageSelection.has(String(i))) : [];
    return fromPositions(triangulate({ positions: cage.positions, faces: list, smoothAngle: 0 }, 0).positions);
  }, [cage, cageMode, cageSelection]);
  useEffect(() => void invalidate(), [lines, points, faces, invalidate]);

  // drag
  const vertices = useMemo(() => selectedVertices(cage, cageMode, cageSelection), [cage, cageMode, cageSelection]);
  const proxy = useMemo(() => new Object3D(), []);
  const drag = useRef<{ part: CustomPart; cage: EditCage; vertices: number[]; toPart: Matrix4; toObject: Matrix4; inverse: Matrix4 } | null>(null);
  useEffect(() => {
    if (drag.current || !vertices.length) return;
    const c = centerOf(cage, vertices);
    proxy.position.set(c[0], c[1], c[2]).applyMatrix4(matrix);
    proxy.quaternion.setFromRotationMatrix(matrix);
    proxy.scale.set(1, 1, 1);
    proxy.updateMatrix();
    invalidate();
  }, [cage, vertices, matrix, proxy, invalidate]);

  const change = () => {
    const d = drag.current;
    if (!d) return;
    proxy.updateMatrix();
    // object space delta, expressed in the part's own frame at the start of the drag
    const delta = d.toPart.clone().multiply(proxy.matrix).multiply(d.inverse).multiply(d.toObject);
    const v = new Vector3();
    saveCage(d.part, mapVertices(d.cage, d.vertices, (p) => v.set(p[0], p[1], p[2]).applyMatrix4(delta).toArray()));
  };

  const overlay = { toneMapped: false, transparent: true, depthTest: false } as const;
  const { position: p, rotation: r } = part;
  return (
    <>
      <group position={[p.x, p.y, p.z]} rotation={[r.x, r.y, r.z]} userData={{ helper: true }}>
        <lineSegments geometry={lines.plain} renderOrder={5}><lineBasicMaterial {...overlay} color="#1f2937" opacity={0.55} /></lineSegments>
        <lineSegments geometry={lines.crease} renderOrder={6}><lineBasicMaterial {...overlay} color={AMBER} /></lineSegments>
        <lineSegments geometry={lines.on} renderOrder={7}><lineBasicMaterial {...overlay} color={BLUE} /></lineSegments>
        <mesh geometry={faces} renderOrder={4} raycast={() => null}><meshBasicMaterial {...overlay} color={BLUE} opacity={0.35} side={2} /></mesh>
        {cageMode === 'vertex' && (
          <>
            <points geometry={points.off} renderOrder={8}><pointsMaterial {...overlay} color="#111827" size={6} sizeAttenuation={false} /></points>
            <points geometry={points.on} renderOrder={9}><pointsMaterial {...overlay} color={BLUE} size={10} sizeAttenuation={false} /></points>
          </>
        )}
      </group>
      <primitive object={proxy} />
      {vertices.length > 0 && gizmo !== 'select' && controls && (
        <TransformControls
          ref={gizmoRef as never}
          object={proxy}
          mode={gizmo}
          space="local"
          size={0.6}
          translationSnap={snap ? snapStep / 2 : null}
          onMouseDown={() => {
            useProjectStore.getState().beginHistoryGroup();
            proxy.updateMatrix();
            drag.current = { part, cage, vertices, toObject: matrix, toPart: matrix.clone().invert(), inverse: proxy.matrix.clone().invert() };
          }}
          onMouseUp={() => {
            drag.current = null;
            useProjectStore.getState().endHistoryGroup();
          }}
          onObjectChange={change}
        />
      )}
    </>
  );
}

function partMatrix({ position: p, rotation: r }: CustomPart): Matrix4 {
  return new Matrix4().compose(new Vector3(p.x, p.y, p.z), new Quaternion().setFromEuler(new Euler(r.x, r.y, r.z)), new Vector3(1, 1, 1));
}

function fromPositions(p: number[]): BufferGeometry {
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
}
const pointGeometry = (c: EditCage, ids: number[]) => fromPositions(ids.flatMap((v) => c.positions.slice(v * 3, v * 3 + 3)));
const lineGeometry = (c: EditCage, keys: string[]) => pointGeometry(c, keys.flatMap((k) => k.split('_').map(Number)));
