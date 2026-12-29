/** On-screen walking stick for touch devices. FirstPersonControls reads stickInput every frame. */
import { useEffect, useRef, useState } from 'react';

/** -1..1, right and down positive. */
export const stickInput = { x: 0, y: 0 };
const REACH = 42; // px

export function TouchStick() {
  const pad = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [touch, setTouch] = useState(() => window.matchMedia('(pointer: coarse)').matches);

  useEffect(() => {
    const seen = (e: PointerEvent) => e.pointerType === 'touch' && setTouch(true);
    window.addEventListener('pointerdown', seen);
    return () => {
      window.removeEventListener('pointerdown', seen);
      stickInput.x = stickInput.y = 0;
    };
  }, []);
  if (!touch) return null;

  const move = (e: React.PointerEvent) => {
    if (!pad.current?.hasPointerCapture(e.pointerId)) return;
    const r = pad.current.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / REACH;
    let y = (e.clientY - r.top - r.height / 2) / REACH;
    const l = Math.hypot(x, y);
    if (l > 1) [x, y] = [x / l, y / l];
    Object.assign(stickInput, { x, y });
    setKnob({ x, y });
  };
  const end = () => {
    stickInput.x = stickInput.y = 0;
    setKnob({ x: 0, y: 0 });
  };
  return (
    <div
      ref={pad}
      data-ui-overlay
      data-testid="touch-stick"
      aria-label="Walk"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      className="absolute bottom-6 left-6 z-10 h-28 w-28 touch-none select-none rounded-full border border-white/40 bg-black/25 backdrop-blur-sm"
    >
      <div
        className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 shadow"
        style={{ marginLeft: knob.x * REACH, marginTop: knob.y * REACH }}
      />
    </div>
  );
}
