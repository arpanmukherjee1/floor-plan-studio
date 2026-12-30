import type { DepthFrame, DepthFusion } from '../capture/depthFusion';
import { lookAt, multiply, perspective, type Mat4 } from '../capture/matrix';
import { encodeSheet, makeShot, MAX_PAGES, PhotoPicker, type PhotoSet, type Shot } from '../capture/photoSet';
import { DEMO, demoFlatBoxes, type Box } from './demoFlat';
import { castRay, shadeHit } from './raycast';
import type { MarkerKind } from '../types';

/**
 * Simulated phone walk through the demo flat: camera poses along a path plus depth images with the kinds of
 * error a phone has (noise growing with distance, a bias per frame, flying pixels at edges, tracking jitter).
 * Feeds the same recorder a real phone feeds. No substitute for trying a real phone.
 */

const FRAME_SECONDS = 0.15;
const TAN_X = 0.38;
const TAN_Y = 0.68;
const EYE = 1.45;

/** Stand here and turn; yaw in degrees, 0 looks towards +z, 90 towards +x. */
export interface Station {
  x: number;
  z: number;
  from: number;
  to: number;
}

export interface Walk {
  boxes: Box[];
  stations: Station[];
  /** The scan's axes start wherever the phone points, so they never line up with the walls. Radians. */
  turn: number;
  /** Tracking error that builds up along the way, per metre walked. */
  drift?: { metres: number; degrees: number; height: number };
}

export const DEMO_WALK: Walk = {
  boxes: demoFlatBoxes(),
  turn: (17 * Math.PI) / 180,
  stations: [
    { x: 2.6, z: 2.1, from: 180, to: 540 },
    { x: 3.9, z: 2.8, from: 180, to: 420 },
    { x: 1.6, z: 3.3, from: 60, to: 330 },
    { x: 4.5, z: 3.4, from: 50, to: 130 },
    { x: 5.9, z: 2.9, from: 90, to: 470 },
    { x: 6.1, z: 1.2, from: 110, to: -190 },
  ],
};

export interface DemoFrame extends DepthFrame {
  seconds: number;
  worldPose: Mat4;
}

/** Repeatable random numbers, so tests see the same walk every time. */
export function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cameraPath(stations: Station[]): { eye: number[]; yaw: number; pitch: number }[] {
  const out: { eye: number[]; yaw: number; pitch: number }[] = [];
  const DEG = Math.PI / 180;
  let step = 0;
  const add = (x: number, z: number, yaw: number) => {
    const pitch = -4 + 27 * Math.sin((step++ * 2 * Math.PI) / 34);
    out.push({ eye: [x, EYE + 0.03 * Math.sin(step / 5), z], yaw: yaw * DEG, pitch: pitch * DEG });
  };
  stations.forEach((s, i) => {
    const before = stations[i - 1];
    if (before) {
      const steps = Math.ceil(Math.hypot(s.x - before.x, s.z - before.z) / 0.1);
      const turn = ((s.from - before.to + 540) % 360) - 180;
      for (let k = 1; k <= steps; k++) {
        const f = k / steps;
        add(before.x + (s.x - before.x) * f, before.z + (s.z - before.z) * f, before.to + turn * f);
      }
    }
    const count = Math.ceil(Math.abs(s.to - s.from) / 4.5);
    for (let k = 0; k <= count; k++) add(s.x, s.z, s.from + ((s.to - s.from) * k) / count);
  });
  return out;
}

/** World -> scan space (phone start position and heading). */
function worldToScan({ turn, stations: [start] }: Walk): Float32Array {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return Float32Array.from([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, -(c * start.x + s * start.z), -EYE, s * start.x - c * start.z, 1]);
}

/** Where a real-world point lies in scan space, had tracking been perfect. */
export function toScanSpace(x: number, y: number, z: number, walk = DEMO_WALK): [number, number, number] {
  const m = worldToScan(walk);
  return [m[0] * x + m[8] * z + m[12], y + m[13], m[2] * x + m[10] * z + m[14]];
}

export function* walkFrames(walk: Walk, seed = 7): Generator<DemoFrame, void> {
  const { boxes, drift } = walk;
  const random = seededRandom(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const projection = perspective(TAN_X, TAN_Y);
  const toScan = worldToScan(walk);
  let walked = 0;
  let last: number[] | null = null;
  for (const { eye, yaw, pitch } of cameraPath(walk.stations)) {
    const target = [eye[0] + Math.sin(yaw) * Math.cos(pitch), eye[1] + Math.sin(pitch), eye[2] + Math.cos(yaw) * Math.cos(pitch)];
    const worldPose = lookAt(eye, target);
    const jitter = [gauss() * 0.004, gauss() * 0.004, gauss() * 0.004];
    let pose = multiply(toScan, worldPose);
    walked += last ? Math.hypot(eye[0] - last[0], eye[2] - last[2]) : 0;
    last = eye;
    if (drift) {
      const a = (drift.degrees * walked * Math.PI) / 180;
      const [c, s, d] = [Math.cos(a), Math.sin(a), drift.metres * walked];
      pose = multiply(Float32Array.from([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, d * 0.8, drift.height * walked, d * 0.6, 1]), pose);
    }
    for (let k = 0; k < 3; k++) pose[12 + k] += jitter[k];
    const bias = 1 + gauss() * 0.004;
    const ripple = random() * 6;
    const trueDepth = (u: number, v: number) => {
      const hit = castRay(boxes, eye, rayDirection(worldPose, u, v));
      return hit ? hit.t : 0;
    };
    const depthAt = (u: number, v: number) => {
      // phones deliver about 90x160 readings per image
      const pu = (Math.floor(u * 90) + 0.5) / 90;
      const pv = (Math.floor(v * 160) + 0.5) / 160;
      let z = trueDepth(pu, pv);
      if (!z) return 0;
      if (random() < 0.06) z = (z + (trueDepth(pu + 1 / 90, pv) || z)) / 2;
      return z * (bias + 0.004 * Math.sin(pu * 7 + ripple) * Math.cos(pv * 9 + ripple)) + gauss() * (0.004 + 0.0035 * z * z);
    };
    yield { depthAt, projection, pose, worldPose, seconds: FRAME_SECONDS };
  }
}

export const demoFrames = () => walkFrames(DEMO_WALK);

/** The rest of the demo walk after a break at `at` (scan x, z), as a phone sees it that starts afresh facing elsewhere. */
export function resumedWalk(at: [number, number]): Walk {
  const away = ({ x, z }: Station) => {
    const [sx, , sz] = toScanSpace(x, 0, z);
    return Math.hypot(sx - at[0], sz - at[1]);
  };
  const nearest = DEMO_WALK.stations.reduce((best, station, i, all) => (away(station) < away(all[best]) ? i : best), 0);
  // one station back, because the look round at the nearest may have been cut short
  const rest = DEMO_WALK.stations.slice(Math.max(0, nearest - 1));
  const { x, z, from } = rest[0];
  // a look all round first: that is what the screen asks for
  const stations = [{ x, z, from: from - 360, to: from }, ...rest];
  return { ...DEMO_WALK, turn: DEMO_WALK.turn + 2.1, stations };
}

/** Unnormalised: one unit along it is one metre of depth. */
function rayDirection(M: Mat4, u: number, v: number): [number, number, number] {
  const x = (2 * u - 1) * TAN_X;
  const y = (1 - 2 * v) * TAN_Y;
  return [M[0] * x + M[4] * y - M[8], M[1] * x + M[5] * y - M[9], M[2] * x + M[6] * y - M[10]];
}

/** Colour every pixel of what the simulated camera sees; y counts from the top. */
export function traceView(boxes: Box[], pose: Mat4, w: number, h: number, put: (x: number, y: number, rgb: number[]) => void): void {
  const eye = [pose[12], pose[13], pose[14]];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dir = rayDirection(pose, (x + 0.5) / w, (y + 0.5) / h);
      put(x, y, shadeHit(castRay(boxes, eye, dir), eye, dir));
    }
}

/** Photos of the demo flat, traced in plain JavaScript. */
export class DemoPhotos implements PhotoSet {
  shots: Shot[] = [];
  readonly photo = { w: 200, h: 360 };
  readonly sheet = { w: 200 * 8, h: 360 * 4 };
  private readonly pages: Uint8Array[] = [];
  private readonly boxes: Box[] = demoFlatBoxes();
  readonly picker = new PhotoPicker();
  private readonly random = seededRandom(3);

  get pageCount(): number {
    return this.pages.length;
  }

  consider(fusion: DepthFusion, frame: DemoFrame): void {
    if (this.shots.length >= 32 * MAX_PAGES) return;
    const accept = this.picker.consider(fusion, frame.pose, frame.seconds);
    if (!accept) return;
    const slot = this.shots.length % 32;
    const page = Math.floor(this.shots.length / 32);
    if (page >= this.pages.length) this.pages.push(new Uint8Array(this.sheet.w * this.sheet.h * 4));
    const x = (slot % 8) * this.photo.w;
    const y = Math.floor(slot / 8) * this.photo.h;
    this.trace(this.pages[page], x, y, frame.worldPose, 0.92 + this.random() * 0.16);
    this.shots.push(makeShot(frame.pose, frame.projection, fusion.depth, { x, y, page }));
    accept();
  }

  private trace(px: Uint8Array, x0: number, y0: number, pose: Mat4, exposure: number): void {
    const { w, h } = this.photo;
    traceView(this.boxes, pose, w, h, (x, y, rgb) => {
      const row = h - 1 - y; // row 0 is the bottom, as in WebGL
      const q = ((y0 + row) * this.sheet.w + x0 + x) * 4;
      for (let c = 0; c < 3; c++) px[q + c] = Math.min(255, rgb[c] * exposure);
      px[q + 3] = 255;
    });
  }

  setLayout(): void {
    // always the same
  }

  readPhoto({ page, x, y }: Shot): Uint8Array {
    const { w, h } = this.photo;
    const px = new Uint8Array(w * h * 4);
    for (let row = 0; row < h; row++) {
      const from = ((y + row) * this.sheet.w + x) * 4;
      px.set(this.pages[page].subarray(from, from + w * 4), row * w * 4);
    }
    return px;
  }

  writePhoto({ page, x, y }: Shot, px: Uint8Array): void {
    const { w, h } = this.photo;
    while (page >= this.pages.length) this.pages.push(new Uint8Array(this.sheet.w * this.sheet.h * 4));
    for (let row = 0; row < h; row++) this.pages[page].set(px.subarray(row * w * 4, (row + 1) * w * 4), ((y + row) * this.sheet.w + x) * 4);
  }

  readThumbs(): Uint8Array[] {
    const w = this.sheet.w >> 2;
    const h = this.sheet.h >> 2;
    return this.pages.map((full) => {
      const small = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          for (let c = 0; c < 4; c++) small[(y * w + x) * 4 + c] = full[((y * 4 + 1) * this.sheet.w + x * 4 + 1) * 4 + c];
      return small;
    });
  }

  encodePage(page: number): Promise<Blob> {
    if (typeof document === 'undefined') return Promise.resolve(new Blob([])); // unit tests
    return encodeSheet(this.pages[page].slice(), this, page);
  }
}

/** What a person would point out during the walk, in demo world coordinates. */
export const DEMO_MARKERS: { kind: MarkerKind; label: string; at: [number, number, number] }[] = [
  { kind: 'door', label: 'Front door', at: [1.05, 1.1, 4.2] },
  { kind: 'furniture', label: 'Nightstand', at: [8.3, 0.5, 2.9] },
];
