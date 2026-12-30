import { newId } from '../../lib/id';
import type { CaptureMode, MarkerKind, Point3, RoomScan, ScanMarker } from '../types';
import { buildScanMesh } from './buildScan';
import { Compass } from './compass';
import { DepthFusion, type DepthFrame, type FusionState } from './depthFusion';
import { multiply, type Mat4 } from './matrix';
import type { Progress } from './photoMapping';
import type { PhotoSet } from './photoSet';
import { Relocator } from './relocate';

/** A walk so far, as plain data for IndexedDB. Photos are kept separately (saved/photoArchive.ts). */
export interface RecorderState {
  mode: CaptureMode;
  fusion: FusionState;
  compass: [number, number, number];
  path: [number, number][];
  markers: ScanMarker[];
}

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
  /** After a break: finds out where the phone is. While it searches nothing is added to the scan. */
  private relocator: Relocator | null = null;
  private origin: Mat4 | null = null;

  constructor(
    readonly mode: CaptureMode,
    readonly photos: PhotoSet | null,
    random?: () => number,
  ) {
    this.fusion = new DepthFusion(mode, random);
  }

  save(): RecorderState {
    return { mode: this.mode, fusion: this.fusion.save(), compass: this.compass.save(), path: this.path, markers: this.markers };
  }

  /** Take over a saved walk. `moved`: the phone starts with new axes and has to find its place first. */
  restore(state: RecorderState, { moved }: { moved: boolean }): void {
    this.fusion.restore(state.fusion);
    this.compass.restore(state.compass);
    this.path.push(...state.path);
    this.markers = state.markers;
    if (moved) this.relocator = new Relocator(this.fusion);
  }

  get finding(): boolean {
    return !!this.relocator;
  }

  /** A pose of the running session in the axes of the scan. */
  place(pose: Mat4): Mat4 {
    return this.origin ? multiply(this.origin, pose) : pose;
  }

  /** `frame.pose` has gone through `place`. Returns false when the frame only served to find the place again. */
  addFrame(frame: DepthFrame): boolean {
    const M = frame.pose;
    if (this.relocator) {
      this.origin = this.relocator.add(frame);
      this.distance = this.relocator.distance;
      if (this.origin) this.relocator = null;
      return false;
    }
    const raw = this.fusion.addFrame(frame);
    const jumped = !this.distance || Math.abs(raw - this.distance) > 0.3;
    this.distance = !(raw > 0) ? 0 : jumped ? raw : this.distance + (raw - this.distance) * 0.3;
    this.heading = Math.atan2(-M[8], M[10]);
    this.compass.sample(M);
    const last = this.path[this.path.length - 1];
    if (!last || Math.hypot(last[0] - M[12], last[1] - M[14]) > 0.15) this.path.push([M[12], M[14]]);
    return true;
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
