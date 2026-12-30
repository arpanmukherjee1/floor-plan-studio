/**
 * Walking at eye height. Keys or the on-screen stick move (with inertia and wall collision).
 * Looking: click for mouse look, or just drag, which also works by touch and while editing.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Euler, Vector3 } from 'three';
import { resolveCollision, type CollSeg } from '../../geometry/collision';
import { standingHeight, type Step } from '../../geometry/steps';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { fpState, resetFp } from '../fpState';
import { stickInput } from './TouchStick';

const PLAYER_RADIUS = 0.25;
const WALK = 2.6; // m/s
const RUN = 5;
/** Sites much larger than a house are crossed faster: up to 3 times walking, 4 times running. */
export const paceFor = (size: number): { walk: number; run: number } => ({
  walk: WALK * Math.min(3, Math.max(1, Math.sqrt(size / 30))),
  run: RUN * Math.min(4, Math.max(1, size / 30)),
});
const RESPONSE = 9; // 1/s, how fast speed follows the keys
const LOOK = 0.0022; // rad per px with the mouse captured
const DRAG_LOOK = 0.0042; // rad per px when dragging
const MAX_PITCH = Math.PI / 2 - 0.05;
const CLICK_SLOP = 5; // px

const MOVES: Record<string, [forward: number, right: number]> = {
  KeyW: [1, 0], ArrowUp: [1, 0],
  KeyS: [-1, 0], ArrowDown: [-1, 0],
  KeyD: [0, 1], ArrowRight: [0, 1],
  KeyA: [0, -1], ArrowLeft: [0, -1],
};

interface Props {
  segments: CollSeg[];
  eyeY: number;
  start: [number, number];
  look?: [number, number];
  /** Terraces that can be climbed. */
  steps?: Step[];
  pace?: { walk: number; run: number };
}

export function FirstPersonControls({ segments, eyeY, start, look = [1, 0], steps = [], pace = { walk: WALK, run: RUN } }: Props) {
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const keys = useRef(new Set<string>());
  const velocity = useRef(new Vector3());
  const height = useRef(0); // above the floor, on a stand

  useEffect(() => {
    resetFp(start[0], eyeY, start[1]);
    camera.position.set(start[0], eyeY, start[1]);
    camera.lookAt(start[0] + look[0], eyeY, start[1] + look[1]);
    velocity.current.set(0, 0, 0);
    height.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eyeY, start[0], start[1], look[0], look[1]]);

  useEffect(() => {
    const held = keys.current;
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const down = (e: KeyboardEvent) => {
      if (!typing(e.target) && !e.ctrlKey && !e.metaKey) held.add(e.code);
    };
    const up = (e: KeyboardEvent) => held.delete(e.code);
    const release = () => held.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', release);
    return () => {
      release();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', release);
    };
  }, []);

  useEffect(() => {
    const euler = new Euler(0, 0, 0, 'YXZ');
    const turn = (dx: number, dy: number) => {
      euler.setFromQuaternion(camera.quaternion);
      euler.y += dx;
      euler.x = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, euler.x + dy));
      euler.z = 0;
      camera.quaternion.setFromEuler(euler);
    };
    let drag: { id: number; x: number; y: number; travelled: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (document.pointerLockElement !== canvas && e.button === 0 && !drag) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, travelled: 0 };
    };
    const onMove = (e: PointerEvent) => {
      if (document.pointerLockElement === canvas) return turn(-e.movementX * LOOK, -e.movementY * LOOK);
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag = { ...drag, x: e.clientX, y: e.clientY, travelled: drag.travelled + Math.hypot(dx, dy) };
      // dragging pulls the picture along, like a map
      if (drag.travelled > CLICK_SLOP) turn(dx * DRAG_LOOK, dy * DRAG_LOOK);
    };
    const onUp = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      const clicked = e.type === 'pointerup' && drag.travelled <= CLICK_SLOP;
      drag = null;
      const busy = useViewStore.getState().threeD.editing || useSelectionStore.getState().tool === 'note';
      if (clicked && e.pointerType === 'mouse' && !busy) void Promise.resolve(canvas.requestPointerLock?.()).catch(() => undefined);
    };
    const touchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      canvas.style.touchAction = touchAction;
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    };
  }, [camera, canvas]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const forward = camera.getWorldDirection(new Vector3()).setY(0).normalize();
    const right = new Vector3(-forward.z, 0, forward.x);
    let f = -stickInput.y;
    let r = stickInput.x;
    for (const code of keys.current) {
      f += MOVES[code]?.[0] ?? 0;
      r += MOVES[code]?.[1] ?? 0;
    }
    const wish = forward.multiplyScalar(f).addScaledVector(right, r).clampLength(0, 1);
    const running = keys.current.has('ShiftLeft') || keys.current.has('ShiftRight');
    wish.multiplyScalar(running ? pace.run : pace.walk);
    const v = velocity.current.lerp(wish, 1 - Math.exp(-dt * RESPONSE));
    if (v.length() < 0.01) v.set(0, 0, 0);
    if (v.x || v.z) {
      const from = { x: camera.position.x, y: camera.position.z };
      const to = resolveCollision({ x: from.x + v.x * dt, y: from.y + v.z * dt }, PLAYER_RADIUS, segments);
      camera.position.x = to.x;
      camera.position.z = to.y;
    }
    if (steps.length) {
      const goal = standingHeight(steps, { x: camera.position.x, y: camera.position.z }, height.current);
      height.current += (goal - height.current) * (1 - Math.exp(-dt * 10));
    }
    camera.position.y = eyeY + height.current;
    const e = new Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    Object.assign(fpState, { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: e.y, pitch: e.x });
  });

  return null;
}
