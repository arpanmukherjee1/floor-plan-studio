import type { Bytes, Sample } from './bytes';
import { mp4 } from './mp4';
import { webm } from './webm';

/**
 * Turns drawn frames into a video file. With WebCodecs every frame is encoded in its own time, so the film runs
 * evenly however slow the computer draws. Without it the canvas is recorded while the film plays.
 */

export interface Caption {
  text: string;
  opacity: number;
}

export interface FilmRecorder {
  realtime: boolean;
  /** The encoder is behind; ask again later. */
  busy: () => boolean;
  add: (picture: HTMLCanvasElement, caption: Caption | null) => void;
  finish: () => Promise<{ blob: Blob; extension: string }>;
  cancel: () => void;
}

const KEY_EVERY = 2; // s
const QUEUE = 6; // frames
const BITS_PER_PIXEL = 0.2;

const CODECS = [
  { codec: 'avc1.640028', kind: 'mp4' },
  { codec: 'avc1.4d0028', kind: 'mp4' },
  { codec: 'avc1.42e028', kind: 'mp4' },
  { codec: 'vp09.00.40.08', kind: 'V_VP9' },
  { codec: 'vp8', kind: 'V_VP8' },
] as const;

/** Paints the picture filling the frame, with the caption burnt in. */
class Page {
  readonly canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;

  constructor(readonly width: number, readonly height: number) {
    Object.assign(this.canvas, { width, height });
    this.g = this.canvas.getContext('2d', { alpha: false, willReadFrequently: true })!; // in main memory: the graphics card is busy drawing
  }

  paint(picture: HTMLCanvasElement, caption: Caption | null): void {
    const { g, width, height } = this;
    const scale = Math.max(width / picture.width, height / picture.height);
    const [w, h] = [picture.width * scale, picture.height * scale];
    g.imageSmoothingQuality = 'high';
    g.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h);
    if (!caption || caption.opacity <= 0) return;
    const size = Math.round(height * 0.042);
    g.save();
    g.globalAlpha = caption.opacity;
    g.font = `600 ${size}px 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,.75)';
    g.shadowBlur = size * 0.5;
    g.fillStyle = '#fff';
    const lines = wrap(g, caption.text, width * 0.84);
    lines.forEach((line, i) => g.fillText(line, width / 2, height * 0.9 - (lines.length - 1 - i) * size * 1.25));
    g.restore();
  }
}

function wrap(g: CanvasRenderingContext2D, caption: string, width: number): string[] {
  const lines = [''];
  for (const word of caption.split(/\s+/)) {
    const longer = `${lines[lines.length - 1]} ${word}`.trim();
    if (g.measureText(longer).width > width && lines[lines.length - 1]) lines.push(word);
    else lines[lines.length - 1] = longer;
  }
  return lines;
}

const even = (n: number) => Math.round(n / 2) * 2;

/** `aspect` of the view on screen: wide views become 16:9, others keep their shape. */
export async function openRecorder(aspect: number, height: number, fps: number): Promise<FilmRecorder> {
  const width = even(height * Math.min(16 / 9, aspect > 1.4 ? 16 / 9 : aspect));
  const page = new Page(width, even(height));
  if (typeof VideoEncoder !== 'undefined') {
    for (const { codec, kind } of CODECS) {
      const config: VideoEncoderConfig = {
        codec, width, height: page.height, framerate: fps, bitrate: Math.round(width * page.height * fps * BITS_PER_PIXEL),
        ...(kind === 'mp4' && { avc: { format: 'avc' } }),
      };
      const { supported } = await VideoEncoder.isConfigSupported(config).catch(() => ({ supported: false }));
      if (supported) return encoded(page, config, kind, fps);
    }
  }
  return recorded(page, fps);
}

function encoded(page: Page, config: VideoEncoderConfig, kind: (typeof CODECS)[number]['kind'], fps: number): FilmRecorder {
  const samples: Sample[] = [];
  let setup: Bytes | null = null;
  let broken: Error | null = null;
  let count = 0;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key' });
      const d = meta?.decoderConfig?.description;
      if (d) setup = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer as ArrayBuffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d as ArrayBuffer).slice();
    },
    error: (e) => (broken = e),
  });
  encoder.configure(config);
  return {
    realtime: false,
    busy: () => !broken && encoder.encodeQueueSize > QUEUE,
    add: (picture, caption) => {
      if (broken) return; // told by finish
      page.paint(picture, caption);
      const frame = new VideoFrame(page.canvas, { timestamp: Math.round((count * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: count % (KEY_EVERY * fps) === 0 });
      frame.close();
      count++;
    },
    finish: async () => {
      if (!broken) await encoder.flush();
      if (broken) throw broken;
      encoder.close();
      const track = { width: page.width, height: page.height, fps, samples };
      if (kind !== 'mp4') return { blob: webm(track, kind), extension: 'webm' };
      if (!setup) throw new Error('The encoder gave no H.264 setup');
      return { blob: mp4(track, setup), extension: 'mp4' };
    },
    cancel: () => encoder.state !== 'closed' && encoder.close(),
  };
}

function recorded(page: Page, fps: number): FilmRecorder {
  if (typeof MediaRecorder === 'undefined') throw new Error('This browser cannot record video');
  const type = ['video/mp4;codecs=avc1.640028', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
  const recorder = new MediaRecorder(page.canvas.captureStream(fps), { ...(type && { mimeType: type }), videoBitsPerSecond: page.width * page.height * fps * BITS_PER_PIXEL });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  return {
    realtime: true,
    busy: () => false,
    add: (picture, caption) => {
      page.paint(picture, caption);
      if (recorder.state === 'inactive') recorder.start();
    },
    finish: () =>
      new Promise((resolve) => {
        recorder.onstop = () => resolve({ blob: new Blob(chunks, { type: recorder.mimeType }), extension: recorder.mimeType.includes('mp4') ? 'mp4' : 'webm' });
        recorder.stop();
      }),
    cancel: () => recorder.state !== 'inactive' && recorder.stop(),
  };
}
