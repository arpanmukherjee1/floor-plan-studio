/**
 * What the light probes look at instead of the real scene. A probe's view is 16 pixels wide, yet every one of its
 * faces used to draw hundreds of meshes with up to a million triangles, which was most of the time a bake took.
 * The stand-in has a few meshes per room, with coarser shapes, and textures replaced by
 * their average colour. Whatever is more than an evenly coloured surface (glass, cut-out leaves, own shaders) keeps its material.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  InstancedMesh,
  Matrix3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SkinnedMesh,
  Vector3,
  type Color,
  type Material,
  type Object3D,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Averages, meanOf, type Mean } from './averageColour';
import { coarser, type CoarseShape } from './coarser';

const addRooms = MeshStandardMaterial.prototype;

/** One material for all: colour, glow, roughness, metalness and whether the back shows come with the corners. */
const material = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide });
material.name = 'Bake stand-in';
material.onBeforeCompile = function standIn(shader, gl) {
  addRooms.onBeforeCompile.call(this, shader, gl);
  const varyings = 'varying vec3 vGlow;\nvarying vec3 vFinish;\n';
  shader.vertexShader = `attribute vec3 glow;\nattribute vec3 finish;\n${varyings}${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvGlow = glow; vFinish = finish;')}`;
  shader.fragmentShader = `${varyings}${shader.fragmentShader
    .replace('#include <roughnessmap_fragment>', 'if ( vFinish.z > 0.5 && ! gl_FrontFacing ) discard;\n\tfloat roughnessFactor = vFinish.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow;')}`;
};

const ATTRIBUTES = [['position', 3], ['normal', 3], ['color', 3], ['glow', 3], ['finish', 3]] as const;

/** A tiny mesh with the stand-in's material, so its shader is compiled together with the others. */
export function standInSample(): Mesh {
  const g = new BufferGeometry();
  for (const [name, size] of ATTRIBUTES) g.setAttribute(name, new BufferAttribute(new Float32Array(size), size));
  return new Mesh(g, material);
}

interface Finish {
  color: Mean;
  glow: Mean;
  /** Roughness, metalness, 1 when it is only seen from the front. */
  surface: Mean;
}

/** Whether a material is no more than an evenly coloured surface when seen from afar. Those with a shader of their own say so. */
function isPlain(m: Material | Material[]): m is MeshStandardMaterial {
  if (Array.isArray(m) || !(m instanceof MeshStandardMaterial)) return false;
  if (m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.vertexColors || m.alphaMap || m.lightMap || m.displacementMap || m.wireframe) return false;
  return (m.side === FrontSide || m.side === DoubleSide) && (m.onBeforeCompile === addRooms.onBeforeCompile || !!m.userData.evenFromAfar);
}

const texturesOf = (m: MeshStandardMaterial): Texture[] => [m.map, m.roughnessMap, m.metalnessMap, m.emissiveMap].filter((t) => !!t);

/** Null when a texture cannot be measured. */
function finishOf(m: MeshStandardMaterial): Finish | null {
  const at = (t: Texture | null): Mean | null => (t ? (meanOf(t) ?? null) : [1, 1, 1]);
  const [map, rough, metal, light] = [at(m.map), at(m.roughnessMap), at(m.metalnessMap), at(m.emissiveMap)];
  if (!map || !rough || !metal || !light) return null;
  const tinted = ({ r, g, b }: Color, by: Mean, k = 1): Mean => [r * by[0] * k, g * by[1] * k, b * by[2] * k];
  return {
    color: tinted(m.color, map),
    glow: tinted(m.emissive, light, m.emissiveIntensity),
    surface: [m.roughness * rough[1], m.metalness * metal[2], m.side === FrontSide ? 1 : 0],
  };
}

interface Piece {
  shape: CoarseShape;
  matrix: Matrix4;
  finish: Finish;
}

type Room = number | null;

const CHUNK = 2.5; // m, meshes are split into: each side of a probe's view draws only what is there

const FULL_OF_LEAVES = 5000; // triangles from which a plant is made coarser too

export class StandIn {
  /** Everything to draw, with the room it belongs to: null is seen from every room. */
  private drawn: { object: Object3D; room: Room }[] = [];
  private own: Mesh[] = [];
  private todo: { mesh: Mesh; room: Room }[] = [];
  /** Evenly coloured surfaces by room and by whether shadows fall on them. */
  private plain = new Map<string, { room: Room; receiveShadow: boolean; pieces: Piece[] }>();
  /** Meshes that are drawn with their own material, by room and material. */
  private others = new Map<string, { room: Room; meshes: Mesh[] }>();
  private lights: Object3D[] = [];
  private real: Object3D[] | null = null;
  private averages: Averages;

  /**
   * @param counts whether the light of a room depends on an object
   * @param detail m, size of the smallest feature that is kept
   */
  constructor(gl: WebGLRenderer, private scene: Scene, roomOf: (item: Object3D) => number, counts: (o: Object3D) => boolean, private detail: number) {
    const visit = (o: Object3D, room: Room) => {
      if (!o.visible || !counts(o)) return;
      if (o.userData.ref?.type === 'item') room = roomOf(o);
      if ('isLight' in o) {
        if (!('isLightProbeGrid' in o)) this.lights.push(o);
      } else if (o instanceof Mesh) this.todo.push({ mesh: o, room });
      for (const c of o.children) visit(c, room);
    };
    visit(scene, null);
    this.averages = new Averages(gl, this.todo.flatMap(({ mesh }) => (isPlain(mesh.material) ? texturesOf(mesh.material) : [])));
  }

  /** Works until the given time. True when the stand-in is complete. */
  build(until: number): boolean {
    if (!this.averages.work(until)) return false;
    while (this.todo.length) {
      if (performance.now() > until) return false;
      this.take(this.todo.pop()!);
    }
    for (const [key, { room, receiveShadow, pieces }] of this.plain) {
      if (performance.now() > until) return false;
      this.add(joined(pieces), material, receiveShadow, room);
      this.plain.delete(key);
    }
    for (const [key, { room, meshes }] of this.others) {
      if (performance.now() > until) return false;
      const one = meshes.length > 1 ? mergeGeometries(meshes.map((m) => loose(m.geometry).applyMatrix4(m.matrixWorld))) : null;
      if (one) this.add(one, meshes[0].material as Material, meshes[0].receiveShadow, room);
      else for (const object of meshes) this.drawn.push({ object, room });
      this.others.delete(key);
    }
    return true;
  }

  private take({ mesh, room }: { mesh: Mesh; room: Room }): void {
    const g = mesh.geometry;
    const { receiveShadow } = mesh;
    const simple = !(mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh) && !!g.attributes.normal && !Object.keys(g.morphAttributes).length && !Array.isArray(mesh.material);
    const finish = simple && isPlain(mesh.material) ? finishOf(mesh.material) : null;
    if (!finish) {
      if (simple && (g.index?.count ?? 0) / 3 > FULL_OF_LEAVES && g.attributes.uv) {
        this.add(thinned(coarser(g, this.detail / 2 / (mesh.matrixWorld.getMaxScaleOnAxis() || 1))).applyMatrix4(mesh.matrixWorld), mesh.material as Material, receiveShadow, room);
        return;
      }
      if (!simple || mesh.matrixWorld.determinant() < 0) return void this.drawn.push({ object: mesh, room });
      const key = `${room}|${(mesh.material as Material).id}|${receiveShadow}|${Object.keys(g.attributes).sort()}`;
      const like = this.others.get(key);
      if (like) like.meshes.push(mesh);
      else this.others.set(key, { room, meshes: [mesh] });
      return;
    }
    const middle = room === null ? undefined : g.boundingSphere?.center.clone().applyMatrix4(mesh.matrixWorld);
    this.of(room, receiveShadow, middle).push({ shape: coarser(g, this.detail / (mesh.matrixWorld.getMaxScaleOnAxis() || 1)), matrix: mesh.matrixWorld.clone(), finish });
  }

  private of(room: Room, receiveShadow: boolean, at?: Vector3): Piece[] {
    const key = `${room}|${receiveShadow}${at ? `|${Math.floor(at.x / CHUNK)}|${Math.floor(at.z / CHUNK)}` : ''}`;
    let group = this.plain.get(key);
    if (!group) this.plain.set(key, (group = { room, receiveShadow, pieces: [] }));
    return group.pieces;
  }

  private add(geometry: BufferGeometry, look: Material, receiveShadow: boolean, room: Room): void {
    const mesh = new Mesh(geometry, look);
    mesh.receiveShadow = receiveShadow;
    this.own.push(mesh);
    this.drawn.push({ object: mesh, room });
  }

  /** Puts the stand-in in the scene's place, next to `grid`. Always followed by leave(). */
  enter(grid: Object3D): void {
    this.real = this.scene.children;
    // Not add(): the objects keep their real parents, and React never gets to see this.
    this.scene.children = [...this.lights, grid, ...this.drawn.map((d) => d.object)];
  }

  /** Shows the furniture of one room only: what is next door hardly lights it. */
  only(room: number): void {
    for (const d of this.drawn) if (d.room !== null) d.object.visible = d.room === room;
  }

  leave(): void {
    if (!this.real) return;
    this.scene.children = this.real;
    this.real = null;
    for (const d of this.drawn) d.object.visible = true;
  }

  dispose(): void {
    this.leave();
    this.averages.dispose();
    this.own.forEach((m) => m.geometry.dispose());
    this.own = [];
    this.drawn = [];
    this.todo = [];
    this.plain.clear();
    this.others.clear();
  }
}

const loose = (g: BufferGeometry) => (g.index ? g.toNonIndexed() : new BufferGeometry().copy(g));

function thinned({ position, normal, uv, index }: CoarseShape): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position.slice(), 3));
  g.setAttribute('normal', new BufferAttribute(normal.slice(), 3));
  if (uv) g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setIndex(new BufferAttribute(index, 1));
  g.normalizeNormals();
  return g;
}

function joined(pieces: Piece[]): BufferGeometry {
  const corners = pieces.reduce((n, p) => n + p.shape.position.length / 3, 0);
  const [position, normal, color, glow, finish] = ATTRIBUTES.map(([, size]) => new Float32Array(corners * size));
  const index = new Uint32Array(pieces.reduce((n, p) => n + p.shape.index.length, 0));
  const v = new Vector3();
  let [at, i] = [0, 0];
  for (const { shape, matrix, finish: f } of pieces) {
    const turn = new Matrix3().getNormalMatrix(matrix);
    const n = shape.position.length / 3;
    for (let k = 0; k < n; k++) {
      v.fromArray(shape.position, k * 3).applyMatrix4(matrix).toArray(position, (at + k) * 3);
      v.fromArray(shape.normal, k * 3).applyMatrix3(turn).normalize().toArray(normal, (at + k) * 3);
      color.set(f.color, (at + k) * 3);
      glow.set(f.glow, (at + k) * 3);
      finish.set(f.surface, (at + k) * 3);
    }
    const mirrored = matrix.determinant() < 0;
    for (let k = 0; k < shape.index.length; k += 3) {
      index[i++] = at + shape.index[k];
      index[i++] = at + shape.index[k + (mirrored ? 2 : 1)];
      index[i++] = at + shape.index[k + (mirrored ? 1 : 2)];
    }
    at += n;
  }
  const g = new BufferGeometry();
  [position, normal, color, glow, finish].forEach((data, k) => g.setAttribute(ATTRIBUTES[k][0], new BufferAttribute(data, ATTRIBUTES[k][1])));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}
