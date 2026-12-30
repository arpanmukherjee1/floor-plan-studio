import type { Camera, Scene } from 'three';
import { useSelectionStore } from '../../state/selectionStore';
import { useEditStore } from '../../render3d/edit/editStore';
import { aim, pick } from '../../render3d/edit/pick';
import { moversOf } from './movers';

const CLICK_SLOP = 5; // px

/** Clicking something that moves on click plays it. Selecting it in the editor goes on as usual. */
export function listenForClicks(canvas: HTMLCanvasElement, el: HTMLElement, scene: Scene, camera: Camera): () => void {
  let down: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => {
    down = e.target === canvas && e.button === 0 && e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
  };
  const onUp = (e: PointerEvent) => {
    const from = down;
    down = null;
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > CLICK_SLOP) return;
    if (useSelectionStore.getState().tool !== 'select' || useEditStore.getState().brushMaterialId) return;
    const captured = document.pointerLockElement === canvas;
    const r = canvas.getBoundingClientRect();
    aim(camera, canvas, captured ? r.left + r.width / 2 : e.clientX, captured ? r.top + r.height / 2 : e.clientY);
    const hit = pick(scene);
    if (hit?.ref) for (const m of moversOf(hit.ref.id)) m.toggle();
  };
  el.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointerup', onUp);
  return () => {
    el.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('pointerup', onUp);
  };
}
