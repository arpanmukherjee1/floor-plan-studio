import { createContext, type CaptureOptions, type CaptureSession } from '../capture/captureSession';
import { PointsView } from '../capture/pointsView';
import { ScanRecorder } from '../capture/recorder';
import { demoFlatBoxes } from './demoFlat';
import { DEMO_MARKERS, demoFrames, DemoPhotos, seededRandom, toScanSpace, traceView, type DemoFrame } from './demoWalk';

/** Plays the simulated walk through the same recorder and point view as a phone, as fast as the computer allows. */

const BACKDROP = { w: 96, h: 172 };
const BUSY_MS = 22; // work per animation frame

export function startDemoCapture({ mode, canvas, onFrame, onEnd }: CaptureOptions, backdrop: HTMLCanvasElement): CaptureSession {
  const gl = createContext(canvas);
  const photos = new DemoPhotos();
  const recorder = new ScanRecorder(mode, photos, seededRandom(1));
  const points = new PointsView(gl);
  const frames = demoFrames();
  const boxes = demoFlatBoxes();
  let running = true;

  const finish = () => {
    if (!running) return;
    running = false;
    if (!recorder.markers.length) for (const m of DEMO_MARKERS) recorder.addMarker(m.kind, m.label, toScanSpace(...m.at));
    onEnd();
  };

  const draw = () => {
    if (!running) return;
    const until = performance.now() + BUSY_MS;
    let latest: DemoFrame | null = null;
    while (performance.now() < until) {
      const next = frames.next();
      if (next.done) return finish();
      latest = next.value;
      recorder.addFrame(latest);
      photos.consider(recorder.fusion, latest);
    }
    if (latest) {
      drawBackdrop(backdrop, boxes, latest);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      points.draw(recorder.fusion, latest.projection, latest.pose, canvas.height * 0.6);
    }
    onFrame(false);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return { recorder, stop: finish, dispose: () => undefined };
}

/** Low-resolution view of the flat, standing in for the camera picture. */
function drawBackdrop(canvas: HTMLCanvasElement, boxes: ReturnType<typeof demoFlatBoxes>, frame: DemoFrame): void {
  canvas.width = BACKDROP.w;
  canvas.height = BACKDROP.h;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(BACKDROP.w, BACKDROP.h);
  traceView(boxes, frame.worldPose, BACKDROP.w, BACKDROP.h, (x, y, rgb) => {
    image.data.set([...rgb, 255], (y * BACKDROP.w + x) * 4);
  });
  ctx.putImageData(image, 0, 0);
}
