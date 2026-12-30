import type { Mat4 } from './matrix';

/** Averages the phone's compass over the walk, because indoor readings wander. */
export class Compass {
  private heading: number | null = null; // of the back camera, clockwise from magnetic north
  private x = 0;
  private y = 0;
  private n = 0;

  private readonly onOrientation = (e: DeviceOrientationEvent) => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    const [a, b, g] = [e.alpha, e.beta, e.gamma].map((v) => (v * Math.PI) / 180);
    const x = -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g));
    const y = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g));
    this.heading = Math.hypot(x, y) > 0.5 ? Math.atan2(x, y) : null;
  };

  start(): void {
    window.addEventListener('deviceorientationabsolute', this.onOrientation as EventListener);
  }
  stop(): void {
    window.removeEventListener('deviceorientationabsolute', this.onOrientation as EventListener);
  }

  /** Compare the current heading with where the tracked camera points. */
  sample(pose: Mat4): void {
    if (this.heading === null || Math.hypot(pose[8], pose[10]) < 0.5) return;
    const d = this.heading - Math.atan2(-pose[8], pose[10]);
    this.x += Math.cos(d);
    this.y += Math.sin(d);
    this.n++;
  }

  save(): [x: number, y: number, n: number] {
    return [this.x, this.y, this.n];
  }
  restore(sums: [number, number, number]): void {
    [this.x, this.y, this.n] = sums;
  }

  /** Direction of north in scan (x, z), or undefined when readings disagreed. */
  north(): [number, number] | undefined {
    if (this.n < 20 || Math.hypot(this.x, this.y) / this.n < 0.75) return undefined;
    const a = -Math.atan2(this.y, this.x);
    return [Math.sin(a), -Math.cos(a)];
  }
}
