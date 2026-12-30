import { be, join, text, type Bytes, type VideoTrack } from './bytes';

/** H.264 frames at a steady rate -> an MP4 file (ISO 14496-12), index first so it starts playing at once. */

const box = (type: string, ...content: ArrayLike<number>[]): Bytes => {
  const body = join(content);
  return join([be(body.length + 8, 4), text(type), body]);
};
const full = (type: string, flags: number, ...content: ArrayLike<number>[]) => box(type, be(0, 1), be(flags, 3), ...content);
const u32 = (...v: number[]) => v.flatMap((x) => be(x, 4));
const u16 = (...v: number[]) => v.flatMap((x) => be(x, 2));
const zeros = (n: number) => new Uint8Array(n);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
const MS = 1000;

/** `avcC`: the decoder configuration the encoder gave (AVCDecoderConfigurationRecord). */
export function mp4({ width, height, fps, samples }: VideoTrack, avcC: Bytes): Blob {
  const n = samples.length;
  const ms = Math.round((n / fps) * MS);
  const ftyp = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41'));
  const entry = box('avc1', zeros(6), u16(1), zeros(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), zeros(32), u16(24, 0xffff), box('avcC', avcC));
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const moov = (offset: number) => {
    const stbl = box('stbl',
      full('stsd', 0, u32(1), entry),
      full('stts', 0, u32(1, n, 1)),
      full('stss', 0, u32(keys.length, ...keys)),
      full('stsc', 0, u32(1, 1, n, 1)),
      full('stsz', 0, u32(0, n, ...samples.map((s) => s.data.length))),
      full('stco', 0, u32(1, offset)));
    const minf = box('minf', full('vmhd', 1, zeros(8)), box('dinf', full('dref', 0, u32(1), full('url ', 1))), stbl);
    const mdia = box('mdia', full('mdhd', 0, u32(0, 0, fps, n), u16(0x55c4, 0)), full('hdlr', 0, u32(0), text('vide'), zeros(12), text('Film\0')), minf);
    const trak = box('trak', full('tkhd', 3, u32(0, 0, 1, 0, ms), zeros(8), u16(0, 0, 0, 0), MATRIX, u32(width * 65536, height * 65536)), mdia);
    return box('moov', full('mvhd', 0, u32(0, 0, MS, ms, 0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)), trak);
  };
  const size = samples.reduce((s, x) => s + x.data.length, 0);
  const start = ftyp.length + moov(0).length + 8;
  return new Blob([ftyp, moov(start), join([be(size + 8, 4), text('mdat')]), ...samples.map((s) => s.data)], { type: 'video/mp4' });
}
