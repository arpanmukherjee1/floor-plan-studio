/** Doll-house / orbit camera. One finger or left drag turns, two fingers or right drag moves, pinch or wheel zooms. */
import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { ComponentRef } from 'react';

type V3 = [number, number, number];

export function OrbitCamera({ target, initial, floorY, reach }: { target: V3; initial: V3; floorY: number; /** m, how far out it can zoom */ reach: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);

  // Only when entering this mode or changing floor: editing walls must not move the view.
  useEffect(() => {
    camera.position.set(...initial);
    controls.current?.target.set(...target);
    controls.current?.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, floorY]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      // Slightly below the horizon, so a camera at eye height can look up at a ceiling...
      maxPolarAngle={Math.PI * 0.68}
      minDistance={0.3}
      maxDistance={reach}
      onChange={() => {
        // ...without ever going underground.
        if (camera.position.y < 0.25) camera.position.y = 0.25;
      }}
    />
  );
}
