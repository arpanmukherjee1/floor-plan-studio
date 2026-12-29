/**
 * Copies the live scene into one the path tracer understands: helpers left out, alpha glass turned into real
 * glass, leaves that let light through, the sun given its true (slightly soft) size, and the room's white balance
 * baked into the lights. Grass and far trees out of view are left out: they are most of the memory and time.
 * Geometry data and textures are shared with the live scene, never modified.
 */
import {
  Box3,
  BufferGeometry,
  Color,
  DataTexture,
  DataUtils,
  DirectionalLight,
  EquirectangularReflectionMapping,
  DoubleSide,
  HalfFloatType,
  InstancedMesh,
  Light,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PointLight,
  RGBAFormat,
  Scene,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from 'three';

/** Whether something at (x, z) with radius r may show in the picture. */
type InView = (x: number, z: number, r: number) => boolean;

type Balance = readonly [number, number, number];
/** The sun as a small disc of parallel lights: soft shadow edges without noise from a tiny bright spot. */
const SUN_LIGHTS = 9;
const SUN_RADIUS = 0.0065; // rad, a touch larger than real for thin haze
/** Share of the light that goes through a leaf instead of bouncing off it. */
const LEAF_TRANSMISSION = 0.45;

export function buildPhotoScene(live: Scene, balance: Balance, inView: InView): { scene: Scene; dispose: () => void } {
  const scene = new Scene();
  const owned: { dispose: () => void }[] = [];
  const materials = new Map<Material, Material>();
  const bulbs: Vector3[] = [];
  live.updateMatrixWorld();
  live.traverseVisible((o) => {
    if (o instanceof PointLight && o.intensity > 0) bulbs.push(o.getWorldPosition(new Vector3()));
  });

  const convert = (m: Material): Material => {
    let c = materials.get(m);
    if (!c) {
      c = convertMaterial(m, balance);
      if (c !== m) owned.push(c);
      materials.set(m, c);
    }
    return c;
  };

  const visit = (o: Object3D) => {
    if (!o.visible || o.userData.helper) return;
    if (o instanceof Mesh && isSolid(o)) {
      // Plants that cast no shadow only matter where they can be seen.
      const copy = (o instanceof InstancedMesh && !o.castShadow ? seenInstances(o, inView, owned) : o.clone(false)) as Mesh<BufferGeometry, Material | Material[]> | null;
      if (!copy) return;
      copy.geometry = ownGeometry(o.geometry);
      copy.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material as Material);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(o.matrixWorld);
      copy.matrixWorldAutoUpdate = true;
      const first = Array.isArray(o.material) ? o.material[0] : (o.material as Material);
      // Sun and lamp light must get through window panes and through the shade around a bulb.
      if (isGlass(first) || (glows(first) && surrounds(o, bulbs))) copy.visibleToShadowRays = false;
      scene.add(copy);
    } else if (o instanceof Light) addLight(scene, o, balance);
    o.children.forEach(visit);
  };
  live.children.forEach(visit);

  if (live.environment) {
    const sky = tintSky(live.environment, balance);
    scene.environment = scene.background = sky;
    owned.push(sky);
  }
  return { scene, dispose: () => owned.forEach((d) => d.dispose()) };
}

const geometries = new WeakMap<BufferGeometry, BufferGeometry>();

/**
 * The tracer sorts the index and adds tangents, which would make the live view compile its shaders again. So it gets
 * its own shell around the same data, kept for the next time because its search tree takes long to build.
 */
function ownGeometry(live: BufferGeometry): BufferGeometry {
  const known = geometries.get(live);
  if (known && known.attributes.position === live.attributes.position && known.userData.version === positionVersion(live)) return known;
  const own = new BufferGeometry();
  Object.assign(own.attributes, live.attributes);
  own.index = live.index?.clone() ?? null;
  own.groups = live.groups;
  own.userData.version = positionVersion(live);
  geometries.set(live, own);
  return own;
}
const positionVersion = ({ attributes: { position } }: BufferGeometry) => ('version' in position ? position.version : position.data.version);

const isGlass = (m: Material) => m.userData.transmission != null;
/** Leaves: marked by `site/planting`, or by name in the plant scans. */
const isLeaf = (m: Material) => m.side === DoubleSide && (!!m.userData.translucent || /lea[fv]|shrub|calathea/i.test(m.name));
const glows = (m: Material) => m instanceof MeshStandardMaterial && m.emissiveIntensity > 0 && m.emissive.getHex() !== 0;

function isSolid(mesh: Mesh): boolean {
  const first = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const count = mesh.geometry.attributes.position?.count ?? 0;
  // Fully transparent, colourless or empty meshes are click targets and shadow tricks, not things to photograph.
  return !!first && count > 0 && first.colorWrite && first.visible && !(first.transparent && first.opacity < 0.02) && (mesh as Partial<InstancedMesh>).count !== 0;
}

function seenInstances(mesh: InstancedMesh, inView: InView, owned: { dispose: () => void }[]): InstancedMesh | null {
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  const { center, radius } = mesh.geometry.boundingSphere!;
  const m = new Matrix4();
  const at = new Vector3();
  const color = new Color();
  const seen: number[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    m.premultiply(mesh.matrixWorld);
    at.copy(center).applyMatrix4(m);
    if (inView(at.x, at.z, radius * m.getMaxScaleOnAxis())) seen.push(i);
  }
  if (!seen.length) return null;
  const copy = new InstancedMesh(mesh.geometry, mesh.material, seen.length);
  seen.forEach((from, to) => {
    mesh.getMatrixAt(from, m);
    copy.setMatrixAt(to, m);
    if (!mesh.instanceColor) return;
    mesh.getColorAt(from, color);
    copy.setColorAt(to, color);
  });
  owned.push(copy);
  return copy;
}

function surrounds(mesh: Mesh, points: Vector3[]): boolean {
  if (!points.length) return false;
  const box = new Box3().setFromObject(mesh).expandByScalar(0.12);
  return points.some((p) => box.containsPoint(p));
}

function convertMaterial(m: Material, balance: Balance): Material {
  if (isGlass(m)) {
    const g = m as MeshPhysicalMaterial;
    const water = !!g.normalMap;
    // Light crosses water on its way down too, but sunlight skips the surface (see visibleToShadowRays).
    const clear = (1 - g.opacity) ** (water ? 2 : 1);
    // thickness 0 = thin pane: no refraction offset, no caustics to wait for
    return new MeshPhysicalMaterial({
      // the live pane is darkened to blend; its true tint is kept aside
      color: new Color(g.userData.glassColor ?? g.color).lerp(new Color('#ffffff'), clear),
      transmission: 1,
      roughness: 0,
      ior: water ? 1.33 : 1.5,
      thickness: 0,
      side: g.side,
      normalMap: g.normalMap,
      normalScale: g.normalScale.clone().multiplyScalar(0.5), // steep ripples would mirror the fence in dark patches
    });
  }
  if (isLeaf(m)) {
    const leaf = MeshStandardMaterial.prototype.copy.call(new MeshPhysicalMaterial(), m as MeshStandardMaterial) as MeshPhysicalMaterial;
    leaf.color.multiplyScalar(1 / (1 - LEAF_TRANSMISSION)); // light let through comes on top of the light bounced back
    // thin and rough: light comes out on the other side in all directions
    return Object.assign(leaf, { transmission: LEAF_TRANSMISSION, thickness: 0, roughness: 1, roughnessMap: null, metalness: 0, metalnessMap: null, normalMap: null });
  }
  if (!glows(m)) return m;
  const c = (m as MeshStandardMaterial).clone();
  c.emissive.r *= balance[0];
  c.emissive.g *= balance[1];
  c.emissive.b *= balance[2];
  return c;
}

function balanced(color: Color, balance: Balance): Color {
  return new Color(color.r * balance[0], color.g * balance[1], color.b * balance[2]);
}

function addLight(scene: Scene, light: Light, balance: Balance): void {
  if (!light.intensity) return;
  const at = light.getWorldPosition(new Vector3());
  const color = balanced(light.color, balance);
  if (light instanceof DirectionalLight) {
    const toSun = at.clone().sub(light.target.getWorldPosition(new Vector3())).normalize();
    const side = new Vector3(0, 1, 0).cross(toSun).normalize();
    const up = toSun.clone().cross(side);
    for (let i = 0; i < SUN_LIGHTS; i++) {
      const r = SUN_RADIUS * Math.sqrt((i + 0.5) / SUN_LIGHTS);
      const a = i * 2.39996;
      const l = new DirectionalLight(color, light.intensity / SUN_LIGHTS);
      l.position.copy(toSun).addScaledVector(side, r * Math.cos(a)).addScaledVector(up, r * Math.sin(a)).multiplyScalar(50);
      scene.add(l, l.target);
    }
  } else if (light instanceof PointLight) {
    const l = new PointLight(color, light.intensity, light.distance, light.decay);
    l.position.copy(at);
    scene.add(l);
  }
}

/** The sky with the white balance applied, as a fresh texture (the live one belongs to the other renderer). */
function tintSky(sky: Texture, balance: Balance): DataTexture {
  const source = sky as DataTexture;
  const { data, width, height } = source.image as { data: Uint16Array; width: number; height: number };
  const out = new Uint16Array(data);
  if (balance.some((g) => Math.abs(g - 1) > 0.01))
    for (let i = 0; i < out.length; i += 4)
      for (let c = 0; c < 3; c++) out[i + c] = DataUtils.toHalfFloat(DataUtils.fromHalfFloat(out[i + c]) * balance[c]);
  const t = new DataTexture(out, width, height, RGBAFormat, HalfFloatType, EquirectangularReflectionMapping);
  t.colorSpace = source.colorSpace;
  t.minFilter = source.minFilter;
  t.magFilter = source.magFilter;
  t.needsUpdate = true;
  return t;
}
