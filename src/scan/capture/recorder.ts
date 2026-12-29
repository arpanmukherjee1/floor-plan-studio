import { newId } from '../../lib/id';
import type { CaptureMode, MarkerKind, Point3, RoomScan, ScanMarker } from '../types';
import { buildScanMesh } from './buildScan';
import { Compass } from './compass';
import { DepthFusion, type DepthFrame } from './depthFusion';
import type { Progress } from './photoMapping';
import type { PhotoSet } from './photoSet';

/** Everything collected during one walk, from the phone or the simulator, until it becomes a RoomScan. */
export class ScanRecorder {
  readonly fusion: DepthFusion;
  readonly compass = new Compass();
  readonly path: [number, number][] = [];
  markers: ScanMarker[] = [];
  /** Distance to the spot under the circle, m; 0 = no reading. */
  distance = 0;
  /** Camera direction on the map, radians clockwise from -z. */
  heading = 0;

  constructor(
    readonly mode: CaptureMode,
    readonly photos: PhotoSet | null,
    random?: () => number,
  ) {
    this.fusion = new DepthFusion(mode, random);
  }

  addFrame(frame: DepthFrame): void {
    const M = frame.pose;
    const raw = this.fusion.addFrame(frame);
    const jumped = !this.distance || Math.abs(raw - this.distance) > 0.3;
    this.distance = !(raw > 0) ? 0 : jumped ? raw : this.distance + (raw - this.distance) * 0.3;
    this.heading = Math.atan2(-M[8], M[10]);
    this.compass.sample(M);
    const last = this.path[this.path.length - 1];
    if (!last || Math.hypot(last[0] - M[12], last[1] - M[14]) > 0.15) this.path.push([M[12], M[14]]);
  }

  /** Pin a marker to the spot under the circle. */
  addMarker(kind: MarkerKind, label: string, position: Point3 | null = this.fusion.aim): ScanMarker | null {
    if (!position) return null;
    const marker: ScanMarker = { id: newId(), kind, label, position: [...position] };
    this.markers = [...this.markers, marker];
    return marker;
  }

  async finish(source: RoomScan['source'], progress: Progress): Promise<RoomScan | null> {
    const mesh = await buildScanMesh(this.fusion, this.photos, progress);
    if (!mesh) return null;
    return {
      name: source === 'demo' ? 'Demo scan' : 'Phone scan',
      mesh,
      markers: this.markers,
      path: this.path,
      sightLines: this.fusion.sightLines.slice(0, this.fusion.sightLineCount * 6),
      north: this.compass.north(),
      source,
      capturedAt: new Date().toISOString(),
    };
  }
}
