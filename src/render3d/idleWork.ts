/**
 * Work that should be done before somebody needs it, in small pieces, while the main thread has nothing better to do:
 * first while the shaders are compiled, later whenever the view rests. Every entry does one piece per call and returns
 * whether there is more.
 */
export type IdleWork = () => boolean;

const all = new Set<IdleWork>();

export function whenIdle(work: IdleWork): () => void {
  all.add(work);
  return () => void all.delete(work);
}

/** Works until the given time, or a little longer: a piece is never cut short. */
export function workWhileIdle(until: number): void {
  for (const work of all) while (performance.now() < until) if (!work()) break;
}
