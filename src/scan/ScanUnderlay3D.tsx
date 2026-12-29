import { useEffect, useMemo, useState } from 'react';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import type { Floor, ScanRef } from '../types/model';
import { storedScanObject } from './view/scanObject';

/** The captured mesh of a floor, shown as a reference inside the 3D view. */
export function ScanUnderlay3D({ floor }: { floor: Floor }) {
  return floor.scan?.visible ? <Underlay scan={floor.scan} elevation={floor.elevation} /> : null;
}

function Underlay({ scan, elevation }: { scan: ScanRef; elevation: number }) {
  const { assetId, opacity, offset, rotationY } = scan;
  const [source, setSource] = useState<Group | null>(null);
  useEffect(() => {
    let live = true;
    void storedScanObject(assetId).then(
      (o) => live && setSource(o),
      (e: unknown) => console.warn('[scan]', e),
    );
    return () => {
      live = false;
    };
  }, [assetId]);

  // own copy of the materials, because opacity belongs to this floor
  const { object, materials } = useMemo(() => {
    const object = source?.clone() ?? null;
    const materials: MeshBasicMaterial[] = [];
    object?.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const own = (mesh.material as MeshBasicMaterial).clone();
      mesh.material = own;
      mesh.raycast = () => undefined; // clicks go through to the real walls and furniture
      materials.push(own);
    });
    return { object, materials };
  }, [source]);

  useEffect(() => {
    for (const m of materials) {
      m.transparent = opacity < 1;
      m.opacity = opacity;
      m.depthWrite = opacity >= 1;
      m.polygonOffset = true; // the scan lies on the very walls it became; let it win
      m.polygonOffsetFactor = -2;
      m.polygonOffsetUnits = -4;
      m.needsUpdate = true;
    }
  }, [materials, opacity]);
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);

  if (!object) return null;
  return <primitive object={object} position={[offset.x, elevation + offset.y, offset.z]} rotation-y={-rotationY} />;
}
