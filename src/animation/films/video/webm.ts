import { be, join, text, type Bytes, type VideoTrack } from './bytes';

/** VP8 or VP9 frames at a steady rate -> a WebM file with an index, so players can jump. */

const bare = (n: number): number[] => be(n, Math.max(1, Math.ceil(Math.log2(n + 1) / 8)));
/** Element: id, length, content. */
const el = (id: number, content: ArrayLike<number>): Bytes => join([bare(id), [0x01, ...be(content.length, 7)], content]);
const num = (id: number, n: number) => el(id, bare(n));
const str = (id: number, s: string) => el(id, text(s));
const float = (id: number, n: number) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, n);
  return el(id, b);
};

export function webm({ width, height, fps, samples }: VideoTrack, codec: 'V_VP8' | 'V_VP9'): Blob {
  const at = (i: number) => Math.round((i / fps) * 1000); // ms
  const header = el(0x1a45dfa3, join([num(0x4286, 1), num(0x42f7, 1), num(0x42f2, 4), num(0x42f3, 8), str(0x4282, 'webm'), num(0x4287, 2), num(0x4285, 2)]));
  const info = el(0x1549a966, join([num(0x2ad7b1, 1_000_000), float(0x4489, at(samples.length)), str(0x4d80, 'Floor Plan Studio'), str(0x5741, 'Floor Plan Studio')]));
  const video = el(0xe0, join([num(0xb0, width), num(0xba, height)]));
  const tracks = el(0x1654ae6b, el(0xae, join([num(0xd7, 1), num(0x73c5, 1), num(0x83, 1), str(0x86, codec), num(0x23e383, Math.round(1e9 / fps)), video])));

  // a cluster per key frame
  const clusters: { time: number; bytes: Bytes }[] = [];
  for (let i = 0; i < samples.length; ) {
    const time = at(i);
    const blocks: Bytes[] = [num(0xe7, time)];
    do {
      const { data, key } = samples[i];
      blocks.push(el(0xa3, join([[0x81], be(at(i) - time, 2), [key ? 0x80 : 0], data])));
      i++;
    } while (i < samples.length && !samples[i].key && at(i) - time < 30_000);
    clusters.push({ time, bytes: el(0x1f43b675, join(blocks)) });
  }
  let offset = info.length + tracks.length; // counted from the start of the segment's content
  const cues = el(0x1c53bb6b, join(clusters.map(({ time, bytes }) => {
    const cue = el(0xbb, join([num(0xb3, time), el(0xb7, join([num(0xf7, 1), num(0xf1, offset)]))]));
    offset += bytes.length;
    return cue;
  })));
  const content = [info, tracks, ...clusters.map((c) => c.bytes), cues];
  const size = content.reduce((s, x) => s + x.length, 0);
  return new Blob([header, join([bare(0x18538067), [0x01, ...be(size, 7)]]), ...content], { type: 'video/webm' });
}
