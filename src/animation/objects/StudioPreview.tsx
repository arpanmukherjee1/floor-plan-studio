import { useEffect, useRef, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Group } from 'three';
import { useStudioStore } from '../../objects/state/studioStore';
import type { CustomObject } from '../../types/model';
import { ObjectMover } from './ObjectMover';
import { endPreview, usePreviewStore } from './previewStore';
import { advance, trackTime } from './timing';

const HOLD = 0.7; // s a movement that plays once stays at its end

/** Around the object in the studio: plays its movement, or shows it at a moment on the timeline. Triggers don't matter here. */
export function StudioPreview({ object, children }: { object: CustomObject; children: ReactNode }) {
  const root = useRef<Group>(null);
  const mover = useRef<ObjectMover | null>(null);
  const run = useRef({ head: 0, wait: 0 });
  const invalidate = useThree((s) => s.invalidate);
  const { animation, parts } = object;
  const moving = usePreviewStore((s) => s.time !== null);

  useEffect(() => {
    if (!moving || !animation?.tracks.length || !root.current) return;
    const m = new ObjectMover(root.current, { ...object, parts, animation });
    mover.current = m;
    m.show(run.current.head = Math.min(animation.duration, usePreviewStore.getState().time ?? 0));
    invalidate();
    return () => {
      mover.current = null;
      m.dispose();
      invalidate();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, animation, parts, invalidate]);

  // scrubbing
  useEffect(() => usePreviewStore.subscribe((s, p) => {
    if (s.playing && !p.playing) run.current = { head: s.time ?? 0, wait: 0 };
    if (!s.playing && s.time !== null && s.time !== p.time) mover.current?.show(s.time);
    invalidate();
  }), [invalidate]);
  // whoever picks a part wants to work on it
  useEffect(() => useStudioStore.subscribe((s, p) => s.selected !== p.selected && endPreview()), []);
  useEffect(() => endPreview, []);

  useFrame((_, delta) => {
    const { playing, set } = usePreviewStore.getState();
    if (!playing || !animation || !mover.current) return;
    const r = run.current;
    const dt = Math.min(delta, 0.1); // the first frame after a rest comes late
    r.head = advance(animation, r.head, dt, true);
    mover.current.show(r.head);
    if (animation.repeat === 'once' && r.head >= animation.duration && (r.wait += dt) > HOLD) return endPreview();
    set({ time: trackTime(animation, r.head) });
    invalidate();
  });
  return <group ref={root}>{children}</group>;
}
