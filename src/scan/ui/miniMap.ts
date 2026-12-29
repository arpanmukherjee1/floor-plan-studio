import { mapCell } from '../capture/depthFusion';
import type { ScanRecorder } from '../capture/recorder';

/** Live map of what was scanned so far, from above: bright = walls and furniture, line = your path. */
export function drawMiniMap(canvas: HTMLCanvasElement, { fusion, path, heading, markers }: ScanRecorder): void {
  const g = canvas.getContext('2d')!;
  const n = canvas.width;
  g.clearRect(0, 0, n, n);
  const here = path[path.length - 1];
  if (!here || !fusion.coverage.size) return;
  let [x0, x1, y0, y1] = [here[0], here[0], here[1], here[1]];
  for (const key of fusion.coverage.keys()) {
    const [x, y] = mapCell(key);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const k = Math.min(n / (x1 - x0 + 0.6), n / (y1 - y0 + 0.6), 60);
  const X = (x: number) => n / 2 + (x - (x0 + x1) / 2) * k;
  const Y = (y: number) => n / 2 + (y - (y0 + y1) / 2) * k;

  for (const [key, count] of fusion.coverage) {
    const [x, y] = mapCell(key);
    g.fillStyle = count > 24 ? '#f1f5f9' : '#64748b';
    g.fillRect(X(x), Y(y), 0.1 * k + 0.5, 0.1 * k + 0.5);
  }
  g.strokeStyle = g.fillStyle = '#38bdf8';
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  g.beginPath();
  path.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
  g.stroke();
  for (const m of markers) {
    g.beginPath();
    g.arc(X(m.position[0]), Y(m.position[2]), 5, 0, 7);
    g.fillStyle = '#fbbf24';
    g.fill();
  }
  g.save();
  g.translate(X(here[0]), Y(here[1]));
  g.rotate(heading);
  g.fillStyle = '#38bdf8';
  g.beginPath();
  g.moveTo(0, -12);
  g.lineTo(8, 8);
  g.lineTo(-8, 8);
  g.fill();
  g.restore();
}
