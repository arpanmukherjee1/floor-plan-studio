import { useEffect, useRef } from 'react';
import { Vector3 } from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { PointerLockControls } from '@react-three/drei';
import { resolveCollision, type CollSeg } from '../../geometry/collision';
import { fpState, resetFp } from '../fpState';

const PLAYER_RADIUS = 0.25;
const SPEED = 3.2; // m/s

/** First-person walk: pointer-lock look + WASD movement with wall collision. */
export function FirstPersonControls({
  segments,
  eyeY,
  start,
  look = [1, 0],
}: {
  segments: CollSeg[];
  eyeY: number;
  start: [number, number];
  look?: [number, number];
}) {
  const { camera } = useThree();
  const keys = useRef<Record<string, boolean>>({});

  useEffect(() => {
    resetFp(start[0], eyeY, start[1]);
    camera.position.set(start[0], eyeY, start[1]);
    camera.lookAt(start[0] + look[0], eyeY, start[1] + look[1]);
    const down = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
    };
    const up = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eyeY, start[0], start[1], look[0], look[1]]);

  useFrame((_, dt) => {
    const step = SPEED * Math.min(dt, 0.05);
    const fwd = new Vector3();
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    const right = new Vector3(-fwd.z, 0, fwd.x); // east when facing north

    const k = keys.current;
    let dx = 0;
    let dz = 0;
    if (k['KeyW'] || k['ArrowUp']) {
      dx += fwd.x * step;
      dz += fwd.z * step;
    }
    if (k['KeyS'] || k['ArrowDown']) {
      dx -= fwd.x * step;
      dz -= fwd.z * step;
    }
    if (k['KeyD'] || k['ArrowRight']) {
      dx += right.x * step;
      dz += right.z * step;
    }
    if (k['KeyA'] || k['ArrowLeft']) {
      dx -= right.x * step;
      dz -= right.z * step;
    }

    if (dx !== 0 || dz !== 0) {
      const next = resolveCollision(
        { x: camera.position.x + dx, y: camera.position.z + dz },
        PLAYER_RADIUS,
        segments,
      );
      camera.position.x = next.x;
      camera.position.z = next.y;
    }
    camera.position.y = eyeY;

    fpState.x = camera.position.x;
    fpState.y = camera.position.y;
    fpState.z = camera.position.z;
  });

  return <PointerLockControls />;
}
