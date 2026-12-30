/**
 * Lamp light from fixtures. A fixed pool of point lights follows the lamps nearest to the viewer: adding or
 * removing real lights would recompile every material, and shadow-casting ones are expensive.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PointLight, Vector3 } from 'three';
import type { Floor } from '../../types/model';
import { useProjectStore } from '../../state/projectStore';
import { keepSlots, lampsOf, nearestLamps, type Lamp } from './lampPlan';
import { aimLight, lampPool } from './lampPool';
import { lightingState } from './lightingStore';

const MAX_LAMPS = 8;
const MAX_SHADOWED = 3;

export function Lamps({ floors }: { floors: Floor[] }) {
  const camera = useThree((s) => s.camera);
  const customObjects = useProjectStore((s) => s.doc.customObjects);
  const materials = useProjectStore((s) => s.doc.materials);
  const lamps = useMemo(() => lampsOf(floors, customObjects, materials), [floors, customObjects, materials]);
  const [chosen, setChosen] = useState<Lamp[]>([]);
  const wait = useRef(0);
  const signature = useMemo(() => JSON.stringify(lamps), [lamps]);

  useLayoutEffect(() => void (lampPool.lamps = lamps), [lamps]);

  useEffect(() => setChosen(nearestLamps(lamps, camera.position, MAX_LAMPS)), [lamps, camera]);
  useFrame(({ controls }, dt) => {
    wait.current += dt;
    if (wait.current < 0.5 || lamps.length <= MAX_SHADOWED) return;
    wait.current = 0;
    // Turning round a house must not swap its lamps, so what counts then is the spot in the middle of the view.
    const middle = (controls as unknown as { target?: Vector3 } | null)?.target;
    const eye = middle && !lightingState.filming ? middle : camera.position;
    const next = nearestLamps(lamps, eye, MAX_LAMPS, chosen, MAX_SHADOWED);
    // Same lamps in the same shadowed slots: nothing to do.
    const key = (l: Lamp[]) => [l.slice(0, MAX_SHADOWED), l.slice(MAX_SHADOWED)].map((g) => g.map((x) => x.id).sort().join()).join('|');
    if (key(next) !== key(chosen)) setChosen(keepSlots(chosen, next, MAX_SHADOWED));
  });

  const slots = Math.min(lamps.length, MAX_LAMPS);
  return (
    <group userData={{ signature }}>
      {Array.from({ length: slots }, (_, i) => <Bulb key={i} lamp={chosen[i]} shadow={i < MAX_SHADOWED} />)}
    </group>
  );
}

function Bulb({ lamp, shadow }: { lamp?: Lamp; shadow: boolean }) {
  const ref = useRef<PointLight>(null);
  useLayoutEffect(() => {
    const light = ref.current!;
    lampPool.lights.push(light);
    return () => void (lampPool.lights = lampPool.lights.filter((l) => l !== light));
  }, []);
  // not as props: the bake borrows the lights and React would not know
  useLayoutEffect(() => {
    aimLight(ref.current!, lamp);
    lightingState.dirty = true;
  }, [lamp]);
  return (
    <pointLight
      ref={ref}
      userData={{ pool: true }}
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
