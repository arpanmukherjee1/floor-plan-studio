import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Box3, NoToneMapping, Vector3, type Group } from 'three';
import type { ScanMarker } from '../types';
import { loadScanObject } from './scanObject';

/** The finished scan in 3D: drag to turn, scroll or pinch to zoom. Walls are see-through from outside. */
export function ScanView3D({ file, markers }: { file: Blob; markers: ScanMarker[] }) {
  const [object, setObject] = useState<Group | null>(null);
  const labels = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    void loadScanObject(file).then((o) => live && setObject(o));
    return () => {
      live = false;
    };
  }, [file]);

  const frame = useMemo(() => {
    if (!object) return null;
    const box = new Box3().setFromObject(object);
    const centre = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    const d = Math.max(size.x, size.z, 3);
    centre.y = box.min.y + 0.8;
    return { centre, eye: new Vector3(centre.x + d * 0.35, centre.y + d * 0.75, centre.z + d * 0.65) };
  }, [object]);

  if (!object || !frame) return <div className="flex h-full items-center justify-center text-sm text-neutral-500">Loading the scan</div>;
  return (
    <div data-testid="scan-view-3d" className="relative h-full w-full overflow-hidden bg-neutral-300 dark:bg-neutral-800">
      <Canvas frameloop="demand" camera={{ position: frame.eye, fov: 45, near: 0.05, far: 200 }} gl={{ toneMapping: NoToneMapping }}>
        <hemisphereLight args={['#ffffff', '#8a8580', 2.5]} />
        <primitive object={object} />
        <LabelPlacer markers={markers} labels={labels} />
        <OrbitControls target={frame.centre} makeDefault />
      </Canvas>
      <div ref={labels} className="pointer-events-none absolute inset-0">
        {markers.map((m) => (
          <span key={m.id} className="absolute left-0 top-0 whitespace-nowrap rounded bg-white/90 px-1.5 py-0.5 text-xs font-medium text-neutral-900 shadow">
            {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Keeps the marker names over their spots while the camera moves. */
function LabelPlacer({ markers, labels }: { markers: ScanMarker[]; labels: RefObject<HTMLDivElement | null> }) {
  const p = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    markers.forEach((m, i) => {
      const el = labels.current?.children[i] as HTMLElement | undefined;
      if (!el) return;
      p.set(...m.position).project(camera);
      el.style.visibility = p.z < 1 ? 'visible' : 'hidden';
      el.style.transform = `translate(${((p.x + 1) / 2) * size.width}px, ${((1 - p.y) / 2) * size.height}px) translate(-50%, -50%)`;
    });
  });
  return null;
}
