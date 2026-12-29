/**
 * Lamp light from fixtures. A fixed pool of point lights follows the lamps nearest to the viewer: adding or
 * removing real lights would recompile every material, and shadow-casting ones are expensive.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PointLight } from 'three';
import type { Floor } from '../../types/model';
import { useProjectStore } from '../../state/projectStore';
import { lampsOf, nearestLamps, type Lamp } from './lampPlan';
import { lightingState } from './lightingStore';

const MAX_LAMPS = 8;
const MAX_SHADOWED = 3;
/** Fixture intensity -> scene light units (see sunPosition.ts). Lamps read as "on" by day, and lead at night. */
export const LAMP_SCALE = 0.075;

export function Lamps({ floors }: { floors: Floor[] }) {
  const camera = useThree((s) => s.camera);
  const customObjects = useProjectStore((s) => s.doc.customObjects);
  const materials = useProjectStore((s) => s.doc.materials);
  const lamps = useMemo(() => lampsOf(floors, customObjects, materials), [floors, customObjects, materials]);
  const [chosen, setChosen] = useState<Lamp[]>([]);
  const wait = useRef(0);

  useEffect(() => setChosen(nearestLamps(lamps, camera.position, MAX_LAMPS)), [lamps, camera]);
  useFrame((_, dt) => {
    wait.current += dt;
    if (wait.current < 0.5 || lamps.length <= MAX_SHADOWED) return;
    wait.current = 0;
    const next = nearestLamps(lamps, camera.position, MAX_LAMPS);
    // Same lamps in the same shadowed slots: nothing to do.
    const key = (l: Lamp[]) => [l.slice(0, MAX_SHADOWED), l.slice(MAX_SHADOWED)].map((g) => g.map((x) => x.id).sort().join()).join('|');
    if (key(next) !== key(chosen)) setChosen(next);
  });

  const slots = Math.min(lamps.length, MAX_LAMPS);
  return Array.from({ length: slots }, (_, i) => <Bulb key={i} lamp={chosen[i]} shadow={i < MAX_SHADOWED} />);
}

function Bulb({ lamp, shadow }: { lamp?: Lamp; shadow: boolean }) {
  const ref = useRef<PointLight>(null);
  useEffect(() => {
    lightingState.dirty = true;
  }, [lamp]);
  return (
    <pointLight
      ref={ref}
      position={lamp?.position ?? [0, -50, 0]}
      color={lamp?.color}
      intensity={(lamp?.intensity ?? 0) * LAMP_SCALE}
      distance={lamp?.distance ?? 1}
      decay={2}
      castShadow={shadow}
      shadow-mapSize={[512, 512]}
      shadow-radius={3}
      shadow-bias={-0.002}
      shadow-normalBias={0.03}
      shadow-camera-near={0.3} // skips the lamp's own shade, which would otherwise hide the bulb
    />
  );
}
