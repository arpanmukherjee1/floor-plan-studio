import { CameraPhotos, type CameraImage } from './cameraPhotos';
import { createContext, type CaptureOptions, type CaptureSession } from './captureSession';
import { PointsView } from './pointsView';
import { PoseTracker, type Tracking } from './poseTracker';
import { restoreWalk } from '../saved/restoreWalk';
import { ScanRecorder } from './recorder';

/** Runs a scan on an Android phone: WebXR AR session with depth sensing and, if allowed, camera photos. */

const NO_DEPTH_AFTER = 8000; // ms of good tracking without a single depth image

/** WebXR raw camera access, not yet in the type definitions. */
type CameraView = XRView & { camera?: { width: number; height: number } };
type CameraBinding = XRWebGLBinding & { getCameraImage?: (camera: NonNullable<CameraView['camera']>) => WebGLTexture | null };

/** Why this device cannot scan, or null when it can. */
export async function phoneScanProblem(): Promise<string | null> {
  if (isAppleMobile()) return 'iPhone and iPad browsers have no access to the depth sensor. Scan with a LiDAR app and open its file here.';
  if (!window.isSecureContext) return 'Scanning needs an https:// address. Open the published version of this app on your phone.';
  if (!navigator.xr) return 'This browser cannot scan. Open this page in Chrome on an Android phone.';
  const ok = await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
  return ok ? null : 'This device has no AR support. Open this page in Chrome on an Android phone.';
}

/** iPads call themselves Macs, but no Mac has a touch screen. */
export const isAppleMobile = (n: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): boolean =>
  /iPhone|iPad|iPod/.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1);

export async function startPhoneCapture({ mode, canvas, overlay, saved, onFrame, onEnd }: CaptureOptions): Promise<CaptureSession> {
  const problem = await phoneScanProblem();
  if (problem) throw new Error(problem);
  const gl = createContext(canvas);
  let session: XRSession;
  try {
    session = await navigator.xr!.requestSession('immersive-ar', {
      requiredFeatures: ['depth-sensing', 'dom-overlay'],
      optionalFeatures: ['camera-access'],
      domOverlay: { root: overlay },
      depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] },
    });
  } catch (e) {
    throw new Error(startFailure(e));
  }

  try {
    const layer = new XRWebGLLayer(session, gl, { antialias: false });
    let binding: CameraBinding | null = null;
    try {
      binding = new XRWebGLBinding(session, gl);
    } catch {
      // no photos then; the scan still works
    }
    await session.updateRenderState({ baseLayer: layer, depthNear: 0.05, depthFar: 20 });
    const space = await session.requestReferenceSpace('local');
    const photos = new CameraPhotos(gl);
    const recorder = new ScanRecorder(mode, photos);
    const earlier = await saved;
    if (earlier) await restoreWalk(recorder, earlier, { moved: true });
    const points = new PointsView(gl);
    const tracker = new PoseTracker();
    recorder.compass.start();

    let running = true;
    let lastDepth = 0;
    let trackedSince = 0;
    let anyDepth = false;
    let cost = 0; // average ms per depth image, so slow phones scan less often instead of stuttering

    const draw = (time: number, frame: XRFrame) => {
      if (!running) return;
      session.requestAnimationFrame(draw);
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const viewer = frame.getViewerPose(space);
      if (!viewer) {
        tracker.lose(time);
        return onFrame('lost');
      }
      const view = viewer.views[0] as CameraView;
      const { pose, steady } = tracker.follow(time, view.transform.matrix, viewer.emulatedPosition);
      const M = recorder.place(pose);
      const P = view.projectionMatrix;
      trackedSince ||= time;
      const tracking: Tracking = !steady ? 'lost' : !anyDepth && time - trackedSince > NO_DEPTH_AFTER ? 'no-depth' : recorder.finding ? 'finding' : 'ok';

      if (steady && time - lastDepth > Math.max(80, cost * 2.5)) {
        const seconds = (time - lastDepth) / 1000;
        const began = performance.now();
        lastDepth = time;
        const info = frame.getDepthInformation(view);
        if (info) {
          anyDepth = true;
          if (recorder.addFrame({ depthAt: safeDepth(info), projection: P, pose: M }))
            photos.consider(recorder.fusion, P, M, seconds, () => cameraImage(binding, view));
          cost += (performance.now() - began - cost) * 0.2;
        }
      }
      const area = layer.getViewport(view)!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
      gl.viewport(area.x, area.y, area.width, area.height);
      if (!recorder.finding) points.draw(recorder.fusion, P, recorder.place(pose), area.height);
      onFrame(tracking);
    };
    space.addEventListener('reset', (e) => {
      if (!tracker.rebase(e.transform?.matrix)) void session.end().catch(() => undefined); // keep what fits together
    });
    session.addEventListener('end', () => {
      running = false;
      recorder.compass.stop();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      onEnd();
    });
    session.requestAnimationFrame(draw);
    return { recorder, stop: () => void session.end().catch(() => undefined), dispose: () => photos.dispose() };
  } catch (e) {
    await session.end().catch(() => undefined);
    throw e;
  }
}

function safeDepth(info: XRCPUDepthInformation): (u: number, v: number) => number {
  return (u, v) => {
    try {
      return info.getDepthInMeters(u, v);
    } catch {
      return 0;
    }
  };
}

function cameraImage(binding: CameraBinding | null, view: CameraView): CameraImage | null {
  if (!binding?.getCameraImage || !view.camera) return null;
  try {
    const texture = binding.getCameraImage(view.camera);
    return texture && { width: view.camera.width, height: view.camera.height, texture };
  } catch {
    return null;
  }
}

function startFailure(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotSupportedError')
    return 'AR depth is not available. Update Chrome and "Google Play Services for AR" from the Play Store and try again. If that does not help, this phone cannot measure depth.';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return "Camera or AR access is blocked. Allow both in Chrome's site settings, then try again.";
  if (name === 'InvalidStateError') return 'Another AR session is still open. Close it, reload this page and try again.';
  return `Scanning could not start: ${e instanceof Error ? e.message : String(e)}`;
}
