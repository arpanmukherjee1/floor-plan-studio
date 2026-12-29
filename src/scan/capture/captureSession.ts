import type { CaptureMode } from '../types';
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
  /** Called whenever there is something new to show. `lost` = tracking lost. */
  onFrame: (lost: boolean) => void;
  onEnd: () => void;
}

export function createContext(canvas: HTMLCanvasElement): WebGLRenderingContext {
  const gl = canvas.getContext('webgl', { xrCompatible: true, alpha: true, antialias: false } as WebGLContextAttributes);
  if (!gl) throw new Error('This browser has no WebGL, which scanning needs.');
  return gl as WebGLRenderingContext;
}
