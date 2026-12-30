import { useEffect, useRef, type RefObject } from 'react';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import type { Vec2 } from '../types/model';

const MIN_ZOOM = 1.2; // px per metre: a 400 m site fits a small window
const MAX_ZOOM = 400;

export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Zoom the plan about a point given in canvas pixels. */
export function zoomAt(p: Vec2, factor: number): void {
  const { twoD: v, setView2D } = useViewStore.getState();
  const zoom = clampZoom(v.zoom * factor);
  const k = zoom / v.zoom;
  setView2D({ zoom, panX: p.x - (p.x - v.panX) * k, panY: p.y - (p.y - v.panY) * k });
}

/**
 * Moving around the plan without the pan tool: wheel, middle-button drag, and on touch screens two fingers
 * to zoom or one finger on anything that isn't being edited. `busy` tells that a touch drags something.
 */
export function usePanZoom(container: RefObject<HTMLDivElement | null>, busy: () => boolean) {
  const isBusy = useRef(busy);
  isBusy.current = busy;

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const local = (x: number, y: number): Vec2 => {
      const r = el.getBoundingClientRect();
      return { x: x - r.left, y: y - r.top };
    };
    const pan = (dx: number, dy: number) => useViewStore.getState().panBy(dx, dy);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(local(e.clientX, e.clientY), e.deltaY < 0 ? 1.1 : 1 / 1.1);
    };

    let middle: Vec2 | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 1) return;
      e.preventDefault(); // no autoscroll
      middle = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!middle) return;
      pan(e.clientX - middle.x, e.clientY - middle.y);
      middle = { x: e.clientX, y: e.clientY };
    };
    const onUp = () => (middle = null);

    let last: { at: Vec2; spread: number; fingers: number } | null = null;
    const read = (t: TouchList) => {
      const [a, b] = [t[0], t[1] ?? t[0]];
      return { at: local((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2), spread: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), fingers: Math.min(2, t.length) };
    };
    const onTouchStart = (e: TouchEvent) => (last = read(e.touches));
    const onTouchMove = (e: TouchEvent) => {
      const now = read(e.touches);
      const tool = useSelectionStore.getState().tool;
      if (last?.fingers === now.fingers && !isBusy.current() && (now.fingers === 2 || tool === 'select')) {
        pan(now.at.x - last.at.x, now.at.y - last.at.y);
        if (now.fingers === 2 && last.spread > 1) zoomAt(now.at, now.spread / last.spread);
      }
      last = now;
    };
    const onTouchEnd = (e: TouchEvent) => (last = e.touches.length ? read(e.touches) : null);

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [container]);
}
