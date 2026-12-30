import type { CaptureMode } from '../types';
import type { Tracking } from './poseTracker';
import type { SavedWalk } from '../saved/unfinished';
import type { ScanRecorder } from './recorder';

/** What the capture screen needs from a running walk, whether a phone or the simulator drives it. */
export interface CaptureSession {
  recorder: ScanRecorder;
  /** End the walk; `onEnd` follows. */
  stop: () => void;
  /** Free GPU memory once the scan is built. */
  dispose: () => void;
}

export interface CaptureOptions {
  mode: CaptureMode;
  canvas: HTMLCanvasElement;
  /** Element shown over the camera picture during AR. */
  overlay: HTMLElement;
  /** An earlier walk to go on with. Awaited after the session has started, which browsers allow only right after a tap. */
  saved?: Promise<SavedWalk | undefined>;
  /** Called whenever there is something new to show. */
  onFrame: (tracking: Tracking) => void;
  /** The walk is over: Finish, the phone's back button, a locked screen or a hidden page. */
  onEnd: () => void;
}

export function createContext(canvas: HTMLCanvasElement): WebGLRenderingContext {
  const gl = canvas.getContext('webgl', { xrCompatible: true, alpha: true, antialias: false } as WebGLContextAttributes);
  if (!gl) throw new Error('This browser has no WebGL, which scanning needs.');
  return gl as WebGLRenderingContext;
}
