/**
 * First-person camera state, kept outside React so it can update every frame (useFrame)
 * without re-renders. The E2E debug bridge reads this to assert on the player position.
 */
export const fpState = {
  x: 0,
  y: 1.6,
  z: 0,
  yaw: 0,
  pitch: 0,
  initialized: false,
};

export function resetFp(x: number, y: number, z: number): void {
  fpState.x = x;
  fpState.y = y;
  fpState.z = z;
  fpState.yaw = 0;
  fpState.pitch = 0;
  fpState.initialized = true;
}
