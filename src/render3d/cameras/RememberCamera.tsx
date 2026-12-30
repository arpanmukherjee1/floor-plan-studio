import { useEffect } from 'react';
import { rememberCamera, takeRememberedCamera } from '../../persistence/workspace';
import { useViewStore } from '../../state/viewStore';
import { cameraBridge } from './cameraBridge';

const EVERY_MS = 1000;

/** Notes where the camera is, and puts it back there after a reload. */
export function RememberCamera() {
  useEffect(() => {
    let last = '';
    const note = () => {
      const at = cameraBridge.get?.();
      if (!at) return;
      const { threeD, activeFloorId } = useViewStore.getState();
      const now = { ...at, mode: threeD.cameraMode, floorId: activeFloorId };
      const key = JSON.stringify(now);
      if (key !== last) rememberCamera(now);
      last = key;
    };
    let timer: ReturnType<typeof setInterval>;
    // the controls mount first and pick their own start
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const before = takeRememberedCamera();
        if (before) cameraBridge.set?.(before.position, before.target);
        timer = setInterval(note, EVERY_MS);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
    };
  }, []);
  return null;
}
