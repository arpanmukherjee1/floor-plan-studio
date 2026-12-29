import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';

/** Doll-house / orbit camera. */
export function OrbitCamera({
  target,
  initial,
}: {
  target: [number, number, number];
  initial: [number, number, number];
}) {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(...initial);
    camera.lookAt(...target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <OrbitControls makeDefault target={target} enableDamping maxPolarAngle={Math.PI / 2 - 0.02} minDistance={1} maxDistance={80} />;
}
