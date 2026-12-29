/**
 * Copies the live scene into one the path tracer understands: helpers left out, alpha glass turned into real
 * glass, the sun given its true (slightly soft) size, and the room's white balance baked into the lights.
 * Geometry and textures are shared with the live scene, never modified.
 */
import {
  Box3,
  Color,
  DataTexture,
  DataUtils,
  DirectionalLight,
  EquirectangularReflectionMapping,
  HalfFloatType,
  Light,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PointLight,
  RGBAFormat,
  Scene,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  type Object3D,
  type Texture,
} from 'three';

type Balance = readonly [number, number, number];
/** The sun as a small disc of parallel lights: soft shadow edges without noise from a tiny bright spot. */
const SUN_LIGHTS = 9;
const SUN_RADIUS = 0.0065; // rad, a touch larger than real for thin haze

export function buildPhotoScene(live: Scene, balance: Balance): { scene: Scene; dispose: () => void } {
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
      const copy = o.clone(false) as Mesh<BufferGeometry, Material | Material[]>;
      copy.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material as Material);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(o.matrixWorld);
      copy.matrixWorldAutoUpdate = true;
      const first = Array.isArray(o.material) ? o.material[0] : (o.material as Material);
      // Sun and lamp light must get through window panes and through the shade around a bulb.
      // Grass and leaves that cast no shadow in the live view would turn the garden black here.
      const thin = isFoliage(first) && !o.castShadow;
      if (isGlass(first) || thin || (glows(first) && surrounds(o, bulbs))) copy.visibleToShadowRays = false;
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

const isGlass = (m: Material) => m.userData.transmission != null;
const isFoliage = (m: Material) => m.userData.foliage === true;
/** Stands in for the light that passes through leaves, which the tracer does not simulate. */
const LEAF_GAIN = 1.9;
const glows = (m: Material) => m instanceof MeshStandardMaterial && m.emissiveIntensity > 0 && m.emissive.getHex() !== 0;

function isSolid(mesh: Mesh): boolean {
  const first = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const count = mesh.geometry.attributes.position?.count ?? 0;
  // Fully transparent, colourless or empty meshes are click targets and shadow tricks, not things to photograph.
  return !!first && count > 0 && first.colorWrite && first.visible && !(first.transparent && first.opacity < 0.02) && (mesh as Partial<InstancedMesh>).count !== 0;
}

function surrounds(mesh: Mesh, points: Vector3[]): boolean {
  if (!points.length) return false;
  const box = new Box3().setFromObject(mesh).expandByScalar(0.12);
  return points.some((p) => box.containsPoint(p));
}

function convertMaterial(m: Material, balance: Balance): Material {
  if (isGlass(m)) {
    const color = 'color' in m ? (m.color as Color).clone() : new Color('#ffffff');
    // thickness 0 = thin pane: no refraction offset, no caustics to wait for
    return new MeshPhysicalMaterial({
      color: color.lerp(new Color('#ffffff'), 0.7),
      transmission: 1,
      roughness: 0,
      ior: 1.5,
      thickness: 0,
      side: m.side,
    });
  }
  if (isFoliage(m)) {
    const c = (m as MeshStandardMaterial).clone();
    c.color.multiplyScalar(LEAF_GAIN);
    return c;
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
