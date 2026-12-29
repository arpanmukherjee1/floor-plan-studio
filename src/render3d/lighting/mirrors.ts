/**
 * True reflections for flat mirrors. Rooms are mirrored from one low-resolution capture (roomShader.ts), which is
 * fine for a glossy table but not for a mirror: those get the scene drawn again from behind the glass.
 *
 * Only mirrors the camera can see are drawn, cropped to the glass, so an unseen mirror costs nothing.
 * The picture sits on a helper mesh over the glass; photo mode, exports and light probes keep the real material.
 */
import {
  Box3, HalfFloatType, Matrix4, Mesh, PerspectiveCamera, Plane, Raycaster, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget,
  type BufferGeometry, type Object3D, type Scene, type WebGLRenderer,
} from 'three';

/** Material slot of mirror glass (catalog/materials.ts). */
const MIRROR_SLOT = 'mat.fixed.mirror';
const MAX_DRAWN = 2;
const MIN_SHARE = 0.02; // of the picture's width or height: smaller mirrors keep the room capture
const SIZES = [128, 192, 256, 384, 512, 768, 1024, 1536, 2048];

interface Glass {
  mesh: Mesh;
  cover: Mesh<BufferGeometry, ShaderMaterial>;
  target: WebGLRenderTarget;
  /** The glass surface, in the mesh's own space. */
  normal: Vector3;
  point: Vector3;
}

function coverMaterial(target: WebGLRenderTarget): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { image: { value: target.texture }, project: { value: new Matrix4() } },
    vertexShader: 'uniform mat4 project; varying vec4 at; void main() { vec4 p = modelMatrix * vec4(position, 1.0); at = project * p; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: 'uniform sampler2D image; varying vec4 at; void main() { gl_FragColor = vec4(texture2DProj(image, at).rgb * vec3(0.93, 0.95, 0.94), 1.0); }',
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
  });
}

/** The largest triangle that looks to the front (+Z, like every item). */
function glassPlane(g: BufferGeometry): { normal: Vector3; point: Vector3 } {
  const pos = g.attributes.position;
  const count = g.index?.count ?? pos.count;
  const vertex = (i: number) => new Vector3().fromBufferAttribute(pos, g.index ? g.index.getX(i) : i);
  let best = { normal: new Vector3(0, 0, 1), point: vertex(0) };
  let area = 0;
  for (let i = 0; i < count; i += 3) {
    const point = vertex(i);
    const normal = vertex(i + 1).sub(point).cross(vertex(i + 2).sub(point));
    const size = normal.length();
    if (size > area && normal.z > size * 0.3) [area, best] = [size, { normal: normal.divideScalar(size), point }];
  }
  return best;
}

/**
 * Part of the picture (clip space x0, y0, x1, y1) a box covers, or null when it is out of view.
 * Exported for its test.
 */
export function screenRect(box: Box3, viewProjection: Matrix4): [number, number, number, number] | null {
  const r: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  let behind = 0;
  for (let i = 0; i < 8; i++) {
    const p = new Vector4(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z, 1).applyMatrix4(viewProjection);
    if (p.w <= 1e-3) {
      behind++;
      continue;
    }
    r[0] = Math.min(r[0], p.x / p.w);
    r[1] = Math.min(r[1], p.y / p.w);
    r[2] = Math.max(r[2], p.x / p.w);
    r[3] = Math.max(r[3], p.y / p.w);
  }
  if (behind === 8) return null;
  if (behind) return [-1, -1, 1, 1];
  const cut = r.map((v) => Math.max(-1, Math.min(1, v))) as typeof r;
  return cut[2] > cut[0] && cut[3] > cut[1] ? cut : null;
}

export class Mirrors {
  private known = new Map<Mesh, Glass>();
  private eye = new PerspectiveCamera();
  private ray = new Raycaster();
  private skip = false;

  constructor(private gl: WebGLRenderer, private scene: Scene) {}

  /**
   * Draw what the visible mirrors show. `width` and `height` are the picture's size in pixels.
   * While `moving` they are coarser and follow every second frame, which keeps walking past one fluid.
   */
  render(camera: PerspectiveCamera, width: number, height: number, moving: boolean): void {
    this.skip = moving && !this.skip;
    if (this.skip) return;
    if (moving) [width, height] = [width * 0.6, height * 0.6];
    const walls: Object3D[] = [];
    const found = new Set<Mesh>();
    this.scene.traverseVisible((o) => {
      if (o.userData.ref?.type === 'wall') walls.push(o);
      else if (o instanceof Mesh && o.userData.slot === MIRROR_SLOT && !o.userData.helper) found.add(o);
    });
    for (const [mesh, glass] of this.known) if (!found.has(mesh)) this.drop(glass);
    if (!found.size) return;

    const from = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const views = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const seen: { glass: Glass; plane: Plane; away: number }[] = [];
    for (const mesh of found) {
      const glass = this.known.get(mesh) ?? this.cover(mesh);
      glass.cover.visible = false;
      const plane = new Plane().setFromNormalAndCoplanarPoint(glass.normal, glass.point).applyMatrix4(mesh.matrixWorld);
      if (plane.distanceToPoint(from) < 0.01) continue; // seen from behind
      const box = new Box3().setFromObject(mesh);
      const rect = screenRect(box, views);
      if (!rect || Math.min(rect[2] - rect[0], rect[3] - rect[1]) < MIN_SHARE * 2) continue;
      if (this.hidden(box, plane.normal, from, walls)) continue;
      seen.push({ glass, plane, away: box.distanceToPoint(from) });
    }
    seen.sort((a, b) => a.away - b.away);
    const drawn = seen.slice(0, MAX_DRAWN);
    for (const { glass, plane } of drawn) this.draw(glass, plane, camera, width, height);
    for (const { glass } of drawn) glass.cover.visible = true;
  }

  /** Behind a wall: neither the middle nor a corner can be seen. */
  private hidden(box: Box3, normal: Vector3, from: Vector3, walls: Object3D[]): boolean {
    const middle = box.getCenter(new Vector3());
    const targets = [middle, ...[box.min, box.max].flatMap((a) => [box.min, box.max].map((b) => new Vector3(a.x, b.y, a.z).lerp(middle, 0.2)))];
    return targets.every((t) => {
      const way = t.clone().addScaledVector(normal, 0.03).sub(from);
      this.ray.far = way.length();
      this.ray.set(from, way.normalize());
      return this.ray.intersectObjects(walls, true).length > 0;
    });
  }

  private draw(glass: Glass, plane: Plane, camera: PerspectiveCamera, width: number, height: number): void {
    const { eye, gl } = this;
    // A camera behind the glass. It is turned, not flipped, so faces keep their winding.
    const reflect = (p: Vector3) => p.addScaledVector(plane.normal, -2 * plane.distanceToPoint(p));
    const position = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const ahead = new Vector3(0, 0, -1).applyMatrix4(camera.matrixWorld);
    const up = new Vector3(0, 1, 0).transformDirection(camera.matrixWorld).reflect(plane.normal);
    eye.position.copy(reflect(position));
    eye.up.copy(up);
    eye.lookAt(reflect(ahead));
    eye.updateMatrixWorld();
    eye.far = camera.far;
    const projection = eye.projectionMatrix.copy(camera.projectionMatrix);

    // Zoom in on the glass, so all pixels and only visible furniture are spent on it.
    const rect = screenRect(new Box3().setFromObject(glass.mesh), new Matrix4().multiplyMatrices(projection, eye.matrixWorldInverse));
    if (!rect) return;
    const [w, h] = [rect[2] - rect[0], rect[3] - rect[1]];
    projection.premultiply(
      new Matrix4().set(2 / w, 0, 0, -(rect[2] + rect[0]) / w, 0, 2 / h, 0, -(rect[3] + rect[1]) / h, 0, 0, 1, 0, 0, 0, 0, 1),
    );
    const fit = (pixels: number) => SIZES.find((s) => s >= pixels) ?? SIZES[SIZES.length - 1];
    glass.target.setSize(fit((w / 2) * width), fit((h / 2) * height));
    glass.cover.material.uniforms.project.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(projection)
      .multiply(eye.matrixWorldInverse);

    // Tilt the near plane onto the glass so the wall behind it isn't drawn (Lengyel, "Oblique View Frustum").
    const local = plane.clone().applyMatrix4(eye.matrixWorldInverse);
    const clip = new Vector4(local.normal.x, local.normal.y, local.normal.z, local.constant);
    const e = projection.elements;
    const corner = new Vector4((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(corner));
    [e[2], e[6], e[10], e[14]] = [clip.x, clip.y, clip.z + 1, clip.w];
    eye.projectionMatrixInverse.copy(projection).invert();

    const before = gl.getRenderTarget();
    gl.setRenderTarget(glass.target);
    gl.clear();
    gl.render(this.scene, eye);
    gl.setRenderTarget(before);
  }

  private cover(mesh: Mesh): Glass {
    const target = new WebGLRenderTarget(SIZES[0], SIZES[0], { type: HalfFloatType, samples: 4 });
    const cover = new Mesh(mesh.geometry, coverMaterial(target));
    cover.userData.helper = true;
    cover.raycast = () => undefined;
    cover.visible = false;
    mesh.add(cover);
    const glass = { mesh, cover, target, ...glassPlane(mesh.geometry) };
    this.known.set(mesh, glass);
    return glass;
  }

  private drop(glass: Glass): void {
    glass.cover.removeFromParent();
    glass.cover.material.dispose(); // the geometry is the mirror's own
    glass.target.dispose();
    this.known.delete(glass.mesh);
  }

  dispose(): void {
    [...this.known.values()].forEach((g) => this.drop(g));
  }
}
