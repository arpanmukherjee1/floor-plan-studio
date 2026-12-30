import { describe, expect, it } from 'vitest';
import { FrameQueue } from './frameQueue';

/** A graphics card that finishes frames when told to. */
function card() {
  const done = new Set<number>();
  let made = 0;
  let lost = false;
  const gl = {
    SYNC_STATUS: 1,
    SIGNALED: 2,
    SYNC_GPU_COMMANDS_COMPLETE: 3,
    fenceSync: () => ++made,
    getSyncParameter: (s: number) => (done.has(s) ? 2 : 0),
    deleteSync: () => undefined,
    flush: () => undefined,
    isContextLost: () => lost,
  };
  return { queue: new FrameQueue(gl as unknown as WebGL2RenderingContext, 2), finish: (n: number) => done.add(n), lose: () => (lost = true) };
}

describe('FrameQueue', () => {
  it('waits while two frames are under way', () => {
    const { queue, finish } = card();
    queue.drawn();
    expect(queue.free).toBe(true);
    queue.drawn();
    expect(queue.free).toBe(false);
    finish(1);
    expect(queue.free).toBe(true);
  });

  it('does not wait forever for a card that is gone', () => {
    const { queue, lose } = card();
    queue.drawn();
    queue.drawn();
    lose();
    expect(queue.free).toBe(true);
  });
});
