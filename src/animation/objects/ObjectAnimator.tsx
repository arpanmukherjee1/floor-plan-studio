import { useEffect, useRef, type ReactNode } from 'react';
import type { Group } from 'three';
import type { CustomObject } from '../../types/model';
import { addMover } from './movers';
import { ObjectMover } from './ObjectMover';

/** Wrap a CustomObject3D in the room with this to let it move. */
export function ObjectAnimator({ object, children }: { object: CustomObject; children: ReactNode }) {
  const root = useRef<Group>(null);
  const { animation, parts } = object;
  useEffect(() => {
    if (!animation?.tracks.length || !root.current) return;
    const mover = new ObjectMover(root.current, { ...object, parts, animation });
    const remove = addMover(mover);
    return () => {
      remove();
      mover.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new name or thumbnail changes nothing here
  }, [animation, parts]);
  return <group ref={root}>{children}</group>;
}
