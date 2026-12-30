/** Small helpers to write binary containers. */

export type Bytes = Uint8Array<ArrayBuffer>;

export function join(parts: ArrayLike<number>[]): Bytes {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Big-endian number of `size` bytes. */
export function be(value: number, size: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < size; i++, value = Math.floor(value / 256)) out.unshift(value % 256);
  return out;
}

export const text = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));

export interface Sample {
  data: Bytes;
  key: boolean;
}

export interface VideoTrack {
  width: number;
  height: number;
  fps: number;
  samples: Sample[];
}
