/** The last of `goal / 2`, `goal / 4`, … that has been reached; 0 before the first. */
export function checkpoint(samples: number, goal: number): number {
  let at = goal / 2;
  while (at > samples) at /= 2;
  return at >= 1 ? at : 0;
}
