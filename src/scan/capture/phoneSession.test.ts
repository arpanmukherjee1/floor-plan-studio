import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureOptions } from './captureSession';
import { guidance } from './guidance';
import { lookAt, perspective, type Mat4 } from './matrix';
import { isAppleMobile, phoneScanProblem, startPhoneCapture } from './phoneSession';

/** The phone session against a pretend browser: no real AR, only the order of events a phone can produce. */

type Draw = (time: number, frame: XRFrame) => void;

class FakeSpace extends EventTarget {}

class FakeSession extends EventTarget {
  next: Draw | null = null;
  ended = false;
  space = new FakeSpace();
  requestAnimationFrame = (d: Draw) => void (this.next = d);
  updateRenderState = async () => undefined;
  requestReferenceSpace = async () => this.space;
  end = async () => {
    if (this.ended) return;
    this.ended = true;
    this.dispatchEvent(new Event('end'));
  };
}

/** Any WebGL call works and returns something harmless. */
const gl = new Proxy({}, { get: (_, key) => (key === key.toString().toUpperCase() ? 1 : () => ({})) });
const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement;
const projection = perspective(0.38, 0.68);

let session: FakeSession;
let requestSession: ReturnType<typeof vi.fn>;
let clock = 0;

/** Show one frame. The phone looks at a wall 2 m ahead of `x`. */
function show({ x = 0, tracked = true, emulated = false, depth = true, after = 100 } = {}) {
  clock += after;
  const matrix = lookAt([x, 1.4, 0], [x, 1.4, -1]);
  const view = { transform: { matrix }, projectionMatrix: projection };
  const frame = {
    getViewerPose: () => (tracked ? { emulatedPosition: emulated, views: [view] } : null),
    getDepthInformation: () => (depth ? { getDepthInMeters: () => 2 } : null),
  };
  session.next!(clock, frame as unknown as XRFrame);
}

async function start() {
  const seen: string[] = [];
  const onEnd = vi.fn();
  const options: CaptureOptions = { mode: 'room', canvas, overlay: {} as HTMLElement, onFrame: (t) => seen.push(t), onEnd };
  return { capture: await startPhoneCapture(options), seen, onEnd };
}

beforeEach(() => {
  clock = 0;
  session = new FakeSession();
  requestSession = vi.fn(async () => session);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { isSecureContext: true }));
  vi.stubGlobal('navigator', { userAgent: 'Android Chrome', maxTouchPoints: 5, xr: { isSessionSupported: async () => true, requestSession } });
  vi.stubGlobal('XRWebGLLayer', class { framebuffer = {}; getViewport = () => ({ x: 0, y: 0, width: 100, height: 200 }); });
  vi.stubGlobal('XRWebGLBinding', class {});
});
afterEach(() => vi.unstubAllGlobals());

describe('scanning on a phone', () => {
  it('collects points and hands over once the walk ends', async () => {
    const { capture, seen, onEnd } = await start();
    for (let k = 0; k < 6; k++) show();
    expect(seen).toEqual(Array(6).fill('ok'));
    expect(capture.recorder.fusion.pointCount).toBeGreaterThan(100);
    capture.stop();
    expect(onEnd).toHaveBeenCalledTimes(1);
    show(); // a late frame after the end is ignored
    expect(seen).toHaveLength(6);
  });

  it('ends by itself when the browser closes the session (locked screen, back button)', async () => {
    const { onEnd } = await start();
    show();
    await session.end();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('adds nothing while tracking is lost and until it has settled again', async () => {
    const { capture, seen } = await start();
    for (let k = 0; k < 4; k++) show();
    const add = vi.spyOn(capture.recorder, 'addFrame');
    show({ tracked: false });
    show({ emulated: true, x: 0.1 });
    show({ x: 1.5 });
    show({ x: 1.5 });
    expect(add).not.toHaveBeenCalled();
    expect(seen.slice(-4)).toEqual(['lost', 'lost', 'lost', 'lost']);
    for (let k = 0; k < 4; k++) show({ x: 1.5 });
    expect(add).toHaveBeenCalled();
    expect(seen.at(-1)).toBe('ok');
  });

  it('lets the pose settle after the page was hidden for a while', async () => {
    const { capture } = await start();
    show();
    const add = vi.spyOn(capture.recorder, 'addFrame');
    show({ after: 8000 });
    expect(add).not.toHaveBeenCalled();
  });

  it('keeps one coordinate system when the browser moves the origin', async () => {
    const { capture } = await start();
    show({ x: 0.2 });
    const poses: Mat4[] = [];
    vi.spyOn(capture.recorder, 'addFrame').mockImplementation((f) => void poses.push(f.pose));
    // the new origin lies 3 m to the right of the old one, so the same spot now has x = -2.8
    const matrix = Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 0, 0, 1]);
    session.space.dispatchEvent(Object.assign(new Event('reset'), { transform: { matrix } }));
    show({ x: -2.8 });
    expect(poses[0][12]).toBeCloseTo(0.2, 5);
  });

  it('stops and keeps the scan when the origin is lost for good', async () => {
    const { onEnd } = await start();
    show();
    session.space.dispatchEvent(new Event('reset'));
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('says so when a phone never sends depth', async () => {
    const { capture, seen } = await start();
    for (let k = 0; k < 90; k++) show({ depth: false });
    expect(seen.at(-1)).toBe('no-depth');
    expect(guidance(capture.recorder.fusion, { tracking: 'no-depth', distance: 0 }).message).toMatch(/no depth/);
  });
});

describe('reasons not to start', () => {
  it.each([
    ['NotAllowedError', /blocked/],
    ['NotSupportedError', /Google Play Services for AR/],
    ['InvalidStateError', /still open/],
  ])('%s', async (name, message) => {
    requestSession.mockRejectedValue(new DOMException('no', name));
    await expect(start()).rejects.toThrow(message);
  });

  it('tells iPhone owners what to do instead', async () => {
    const iPhone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)', maxTouchPoints: 5 };
    vi.stubGlobal('navigator', iPhone);
    expect(await phoneScanProblem()).toMatch(/LiDAR app/);
    expect(isAppleMobile({ userAgent: 'Macintosh; Intel Mac OS X', maxTouchPoints: 5 })).toBe(true);
    expect(isAppleMobile({ userAgent: 'Macintosh; Intel Mac OS X', maxTouchPoints: 0 })).toBe(false);
  });

  it('closes the session again when setting it up fails', async () => {
    session.requestReferenceSpace = async () => Promise.reject(new Error('no space'));
    await expect(start()).rejects.toThrow('no space');
    expect(session.ended).toBe(true);
  });
});
