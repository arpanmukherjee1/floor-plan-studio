/**
 * Bakes indirect light for one floor: a grid of light probes (sky through the windows, sun patches and lamps,
 * bounced a few times) plus one reflection capture per room, and meters each room for the exposure.
 * Works in slices so the view stays responsive; results replace the previous bake in one go.
 */
import {
  CubeCamera,
  DataTexture,
  FloatType,
  InstancedMesh,
  LinearFilter,
  Mesh,
  NearestFilter,
  PMREMGenerator,
  RGFormat,
  RedFormat,
  Vector3,
  WebGLCubeRenderTarget,
  type CubeTexture,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';
import type { Floor } from '../../types/model';
import { StandIn } from './bakeStandIn';
import { meterRoom, type CameraSetting } from './exposure';
import { borrowPool } from './lampPool';
import { lightingState } from './lightingStore';
import { buildRoomMap, placeProbes, roomAt, type ProbeColumns, type RoomInfo, type RoomMap } from './roomMap';
import { roomUniforms } from './roomShader';

const PASSES = 3; // direct light + 2 bounces
const LAYERS = 3; // probes above each other
const CUBE = 16; // px per face of a probe's view
const FAR = 80;
const BATCH = 8; // probes between looks at the clock
const METER_SIZE = 16;
const MAX_REFLECTIONS = 10; // rooms with their own reflection, largest first

/** A probe grid whose columns can be nudged out of walls. */
class RoomProbeGrid extends LightProbeGridWebGL {
  /** Called with the room of each probe before it is captured. */
  onProbe: ((room: number, at: Vector3) => void) | null = null;
  constructor(private columns: ProbeColumns, private base: number, private tallest: number, private roomInfo: RoomInfo[]) {
    super(columns.size.x, tallest, columns.size.y, columns.nx, LAYERS, columns.nz);
    this.position.set(columns.min.x + columns.size.x / 2, base + tallest / 2, columns.min.y + columns.size.y / 2);
    this.updateBoundingBox();
    this.updateMatrixWorld();
  }
  /**
   * Puts what was captured into the texture, which takes dozens of draws however little it is. So only once per
   * pass: nobody looks at a pass before it is complete.
   */
  protected _repackProbes(gl: WebGLRenderer, _start: number, end: number): void {
    const { x, y, z } = this.resolution;
    if (end === x * y * z) (LightProbeGridWebGL.prototype as unknown as { _repackProbes: (...a: unknown[]) => void })._repackProbes.call(this, gl, 0, end);
  }
  /** Creates the textures, so shaders can be compiled for a scene that has this grid. */
  prepare(): void {
    (this as unknown as { _ensureTextures: () => void })._ensureTextures();
  }
  override getProbePosition(ix: number, iy: number, iz: number, target: Vector3): Vector3 {
    super.getProbePosition(ix, iy, iz, target);
    const column = iz * this.columns?.nx + ix;
    const p = this.columns?.positions[column];
    if (!p) return target;
    const room = this.columns.rooms[column];
    // lower rooms than the highest have their probes closer together
    const low = (this.roomInfo[room - 1]?.height ?? this.tallest) / this.tallest;
    target.set(p.x, this.base + (target.y - this.base) * low, p.y);
    this.onProbe?.(room, target);
    return target;
  }
}

export interface RoomReflection {
  room: RoomInfo;
  texture: CubeTexture;
  position: Vector3;
  maxLod: number;
  dispose: () => void;
}

/** One finished (or running) bake and everything the shaders need from it. */
export interface Bake {
  map: RoomMap;
  grid: RoomProbeGrid;
  roomTexture: DataTexture;
  columnTexture: DataTexture;
  indoorY: [bottom: number, top: number, eaves: number];
  /** m, how far probes look. */
  far: number;
  reflections: Map<number, RoomReflection>;
  settings: Map<number, CameraSetting>;
}

function byteTexture(data: Uint8Array, w: number, h: number, format: typeof RedFormat | typeof RGFormat): DataTexture {
  const t = new DataTexture(data as Uint8Array<ArrayBuffer>, w, h, format);
  t.unpackAlignment = 1;
  t.minFilter = t.magFilter = format === RGFormat ? LinearFilter : NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** @param top height up to which spots over the rooms count as indoors (roof included when it is shown) */
export function createBake(floor: Floor, top: number, eaves = 1e6): Bake | null {
  const map = buildRoomMap(floor);
  if (!map) return null;
  const columns = placeProbes(map, floor);
  return {
    map,
    grid: new RoomProbeGrid(columns, floor.elevation, Math.max(...map.rooms.map((r) => r.height)), map.rooms),
    roomTexture: byteTexture(map.data, map.width, map.height, RGFormat),
    columnTexture: byteTexture(columns.rooms, columns.nx, columns.nz, RedFormat),
    indoorY: [floor.elevation - 0.25, top, eaves],
    far: Math.max(FAR, Math.hypot(map.size.x, map.size.y) * 1.2),
    reflections: new Map(),
    settings: new Map(),
  };
}

export function disposeBake(bake: Bake): void {
  bake.grid.removeFromParent();
  bake.grid.dispose();
  bake.roomTexture.dispose();
  bake.columnTexture.dispose();
  bake.reflections.forEach((r) => r.dispose());
}

/** Point the shaders at a bake. */
export function applyBake(bake: Bake): void {
  const { map } = bake;
  roomUniforms.fpRoomMap.value = bake.roomTexture;
  roomUniforms.fpProbeRooms.value = bake.columnTexture;
  roomUniforms.fpRoomRect.value.set(map.min.x, map.min.y, 1 / map.size.x, 1 / map.size.y);
  roomUniforms.fpIndoorY.value.set(...bake.indoorY, 0);
}

export function showReflection(r: RoomReflection | undefined, floor: Floor, strength: number): void {
  const info = roomUniforms.fpReflectionInfo.value;
  if (!r) return void info.set(0, 0, 0);
  roomUniforms.fpReflection.value = r.texture;
  roomUniforms.fpReflectionPos.value.copy(r.position);
  roomUniforms.fpReflectionMin.value.set(r.room.min.x, floor.elevation, r.room.min.y);
  roomUniforms.fpReflectionMax.value.set(r.room.max.x, floor.elevation + r.room.height, r.room.max.y);
  info.set(r.room.id, r.maxLod, strength);
}

export class ProbeBaker {
  private pass = 0;
  private next = 0;
  private rooms: RoomInfo[];
  private pmrem: PMREMGenerator;
  private meterTarget = new WebGLCubeRenderTarget(METER_SIZE, { type: FloatType });
  private meterCamera: CubeCamera;
  private standIn: StandIn;
  /** m between probes. */
  private spacing: number;

  constructor(
    private gl: WebGLRenderer,
    private scene: Scene,
    private floor: Floor,
    readonly bake: Bake,
    /** The bake on screen, hidden while this one renders. */
    private shown: Bake | null,
  ) {
    this.rooms = [...bake.map.rooms].sort((a, b) => b.area - a.area);
    this.pmrem = new PMREMGenerator(gl);
    this.meterCamera = new CubeCamera(0.05, bake.far, this.meterTarget);
    bake.grid.prepare();
    bake.grid.visible = !shown;
    if (!shown) applyBake(bake);
    scene.add(bake.grid);
    this.spacing = Math.sqrt((bake.map.size.x * bake.map.size.y) / (bake.grid.resolution.x * bake.grid.resolution.z));
    const roomOf = ({ matrixWorld: { elements: e } }: Object3D) => roomAt(bake.map, { x: e[12], y: e[14] });
    this.standIn = new StandIn(gl, scene, roomOf, countsForBake(this.spacing), Math.max(DETAIL, this.spacing * DETAIL_SHARE));
  }

  /** Direct light is in, so the unfinished bake already beats having none. */
  get usable(): boolean {
    return this.pass > 0;
  }

  /** Gets the stand-in ready until the given time, for while there is nothing else to do. */
  prepare(until: number): boolean {
    return this.standIn.build(until);
  }

  /** Work for about `budget` ms. True when finished. Shadow maps must be up to date. */
  step(budget: number): boolean {
    const { bake, gl, shown } = this;
    const until = performance.now() + budget;
    if (!this.standIn.build(until)) return false;
    const pool = borrowPool((at) => roomAt(bake.map, at));
    if (shown) shown.grid.visible = false;
    applyBake(bake);
    const reflection = roomUniforms.fpReflectionInfo.value.clone();
    roomUniforms.fpReflectionInfo.value.set(0, 0, 0);
    // The grid re-renders all shadow maps on every call; nothing moved, so skip that.
    const { shadowMap } = gl;
    const renderShadows = shadowMap.render;
    shadowMap.render = () => undefined;
    try {
      if (this.pass < PASSES) this.probes(until, pool);
      if (this.pass < PASSES) return false;
      if (this.rooms.length) this.reflections(until, pool);
      return !this.rooms.length;
    } finally {
      pool.giveBack();
      shadowMap.render = renderShadows;
      shadowMap.needsUpdate = false;
      bake.grid.visible = !shown; // the first bake is shown while it improves
      roomUniforms.fpReflectionInfo.value.copy(reflection);
      if (shown) {
        shown.grid.visible = true;
        applyBake(shown);
      }
    }
  }

  private probes(until: number, pool: ReturnType<typeof borrowPool>): void {
    const { grid, far } = this.bake;
    const total = grid.resolution.x * grid.resolution.y * grid.resolution.z;
    grid.onProbe = (room, at) => {
      pool.light(room, at);
      this.standIn.only(room);
    };
    this.standIn.enter(grid);
    try {
      while (this.pass < PASSES && performance.now() < until) {
        const count = Math.min(BATCH, total - this.next);
        grid.bake(this.gl, this.scene, { start: this.next, count, pass: this.pass, cubemapSize: CUBE, near: 0.05, far });
        this.next += count;
        if (this.next >= total) [this.next, this.pass] = [0, this.pass + 1];
      }
    } finally {
      this.standIn.leave();
      grid.onProbe = null;
    }
  }

  /** What rooms mirror and how bright they are, seen in the real scene. */
  private reflections(until: number, pool: ReturnType<typeof borrowPool>): void {
    const { scene, bake } = this;
    const hidden: Object3D[] = [];
    const counts = countsForBake(this.spacing);
    scene.traverseVisible((o) => void (counts(o) || hidden.push(o)));
    hidden.forEach((o) => (o.visible = false));
    bake.grid.visible = true;
    try {
      while (this.rooms.length && performance.now() < until) {
        const room = this.rooms.shift()!;
        pool.light(room.id, { x: room.center.x, y: 0, z: room.center.y });
        this.captureRoom(room);
      }
    } finally {
      hidden.forEach((o) => (o.visible = true));
    }
  }

  private captureRoom(room: RoomInfo): void {
    const { bake, gl, scene, floor } = this;
    const position = new Vector3(room.center.x, floor.elevation + Math.min(1.5, floor.height * 0.6), room.center.y);
    this.meterCamera.position.copy(position);
    this.meterCamera.update(gl, scene);
    const face = new Float32Array(METER_SIZE * METER_SIZE * 4);
    const all = new Float32Array(face.length * 6);
    for (let i = 0; i < 6; i++) {
      gl.readRenderTargetPixels(this.meterTarget, 0, 0, METER_SIZE, METER_SIZE, face, i);
      all.set(face, i * face.length);
    }
    // A lost graphics context reads back black, which would open the exposure all the way, in photo mode too.
    if (!gl.getContext().isContextLost()) bake.settings.set(room.id, meterRoom(all));
    if (bake.reflections.size >= MAX_REFLECTIONS) return;
    const target = this.pmrem.fromScene(scene, 0, 0.05, bake.far, { position });
    bake.reflections.set(room.id, {
      room,
      position,
      texture: target.texture as unknown as CubeTexture,
      maxLod: target.texture.mipmaps.length - 1,
      dispose: () => target.dispose(),
    });
  }

  dispose(): void {
    this.standIn.dispose();
    this.pmrem.dispose();
    this.meterTarget.dispose();
    lightingState.dirty = true;
  }
}

const DETAIL = 0.05; // m, smallest feature a probe gets to see
const DETAIL_SHARE = 0.04; // the same as a share of the distance between probes
const TINY = 0.24; // m, radius below which a mesh cannot change a room's light
const TINY_SHARE = 0.25; // the same as a share of the distance between probes, for large buildings

/**
 * Tells what the bake looks at. Not helpers, nor what costs a lot to draw and adds next to nothing to a 16 px view:
 * grass and leaves (all instanced meshes are planting), tiny parts, and whatever says so itself with `userData.skipBake`.
 */
function countsForBake(spacing: number): (o: Object3D) => boolean {
  const tiny = Math.max(TINY, spacing * TINY_SHARE);
  return (o) => {
    if (o instanceof InstancedMesh || o.userData.skipBake) return false;
    if (o.userData.helper && (o instanceof Mesh || o.children.length || 'isLine' in o || 'isSprite' in o)) return false;
    if (!(o instanceof Mesh)) return true;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const glows = !Array.isArray(o.material) && o.material.emissiveIntensity > 0 && o.material.emissive?.getHex() > 0;
    return glows || o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() >= tiny;
  };
}
