import { useEffect, useMemo } from 'react';
import { BoxGeometry, BufferAttribute, type BufferGeometry, Color, CylinderGeometry, Matrix4, MeshBasicMaterial, NoToneMapping, Quaternion, SphereGeometry, Vector3, type WebGLRenderer } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import type { Floor, ServicePoint, ServiceRun, ServiceSystem } from '../types/model';
import { kindOf, systemInfo } from './kinds';

/**
 * Pipes, ducts, conduits and fittings of the systems switched on, seen through walls and ground like an x-ray. They are
 * helpers: photo mode, exports, picking and the light bake skip them, and their colours are fixed whatever the light does.
 */
export function Services3D() {
  const visible = useViewStore((s) => s.visibleSystems);
  const activeId = useViewStore((s) => s.activeFloorId);
  const all = useViewStore((s) => s.threeD.showAllFloors);
  const floors = useProjectStore((s) => s.doc.building.floors);
  if (!visible.length) return null;
  const upTo = Math.max(0, floors.findIndex((f) => f.id === activeId));
  return (
    <group userData={{ helper: true, skipBake: true }}>
      {floors.filter((f, i) => f.services && (all || i <= upTo)).map((f) => (
        <group key={f.id} position={[0, f.elevation, 0]}>
          {visible.map((s) => <System key={s} floor={f} system={s} />)}
        </group>
      ))}
    </group>
  );
}

/** Colours are baked per vertex with a little shade, because light from the scene must not reach through walls. */
const material = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, depthTest: false, depthWrite: false });
/**
 * True size near by. From where the whole house is in view a cable is thinner than a pixel, so nothing gets thinner than a
 * share of the picture's height: each vertex moves away from `core`, the middle of its pipe or fitting.
 */
material.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 core;\nattribute vec2 least; // radius, smallest share of the height')
    .replace(
      '#include <begin_vertex>',
      `vec4 middle = projectionMatrix * modelViewMatrix * vec4(core, 1.0);
      float wanted = 2.0 * least.y * max(middle.w, 0.0) / projectionMatrix[1][1];
      vec3 transformed = core + (position - core) * max(1.0, wanted / least.x);`,
    );
};
const THIN_PIPE = 0.0019;
const SMALL_FITTING = 0.006;

/** Notes for every vertex the middle it belongs to: the nearest point of the line a-b. */
function around(g: BufferGeometry, a: Vector3, b: Vector3, rad: number, share: number): BufferGeometry {
  const pos = g.getAttribute('position');
  const [core, least] = [new Float32Array(pos.count * 3), new Float32Array(pos.count * 2)];
  const [v, along] = [new Vector3(), b.clone().sub(a)];
  const long = along.lengthSq();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).sub(a);
    const t = long ? Math.min(1, Math.max(0, v.dot(along) / long)) : 0;
    v.copy(a).addScaledVector(along, t).toArray(core, i * 3);
    least.set([rad, share], i * 2);
  }
  return g.setAttribute('core', new BufferAttribute(core, 3)).setAttribute('least', new BufferAttribute(least, 2));
}

/** The picture is exposed afterwards like a photo; undo that, so a pipe has the same colour by day and by night. */
function fixExposure(gl: WebGLRenderer): void {
  const film = useViewStore.getState().threeD.quality === 'realistic' && gl.toneMapping === NoToneMapping;
  material.color.setScalar(film ? 0.85 / Math.max(1e-3, gl.toneMappingExposure) : 1);
}

function System({ floor, system }: { floor: Floor; system: ServiceSystem }) {
  const { services } = floor;
  const geometry = useMemo(() => {
    const parts = [...(services?.runs ?? []).filter((r) => r.system === system).flatMap(runParts), ...(services?.points ?? []).filter((p) => p.system === system).flatMap(pointParts)];
    if (!parts.length) return null;
    const merged = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    paint(merged, new Color(systemInfo(system).color));
    return merged;
  }, [services, system]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry && <mesh geometry={geometry} material={material} renderOrder={40} raycast={() => null} onBeforeRender={fixExposure} userData={{ helper: true, skipBake: true }} />;
}

const CABLES = ['power', 'lighting', 'data', 'fire'];
const UP = new Vector3(0, 1, 0);

/** Radius in metres; cables are drawn as their conduit. */
const radius = (r: ServiceRun): number => (CABLES.includes(r.system) ? 0.009 : Math.max(0.011, r.size / 2000));

function runParts(r: ServiceRun): BufferGeometry[] {
  const rad = radius(r);
  const sides = rad > 0.03 ? 16 : 8;
  const pts = r.path.map((p) => new Vector3(p.x, p.y, p.z));
  const out: BufferGeometry[] = [];
  pts.slice(1).forEach((b, i) => {
    const a = pts[i];
    const dir = b.clone().sub(a);
    const length = dir.length();
    if (length < 1e-4) return;
    const tube = new CylinderGeometry(rad, rad, length, sides, 1);
    tube.applyMatrix4(new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(UP, dir.normalize()), new Vector3(1, 1, 1)));
    out.push(around(tube, a, b, rad, THIN_PIPE));
    if (i) out.push(around(new SphereGeometry(rad * 1.12, sides, 6).translate(a.x, a.y, a.z), a, a, rad, THIN_PIPE));
  });
  return out;
}

/** Width, height, depth of a fitting; 'round' ones stand or hang with the first number as diameter. */
const BODIES: Record<string, [number, number, number, 'round'?]> = {
  consumerUnit: [0.42, 0.26, 0.11], supplyIntake: [0.3, 0.45, 0.18], earthRod: [0.03, 1.2, 0.03, 'round'], socketCee: [0.11, 0.16, 0.1], cookerOutlet: [0.09, 0.15, 0.04],
  evCharger: [0.24, 0.36, 0.13], doorMotor: [0.3, 0.3, 0.3], ceilingFan: [1.1, 0.05, 1.1, 'round'], lamp: [0.14, 0.05, 0.14, 'round'], downlight: [0.09, 0.04, 0.09, 'round'], linearLamp: [0.9, 0.04, 0.05],
  highBay: [0.4, 0.2, 0.4, 'round'], mastLight: [0.3, 0.2, 0.3, 'round'], emergencyLight: [0.32, 0.14, 0.05], dataHub: [0.26, 0.2, 0.06], accessPoint: [0.2, 0.04, 0.2, 'round'],
  smokeAlarm: [0.12, 0.045, 0.12, 'round'], heatAlarm: [0.12, 0.045, 0.12, 'round'], extinguisher: [0.16, 0.5, 0.16, 'round'], waterTank: [1.1, 0.9, 1.1, 'round'], waterHeater: [0.5, 1.2, 0.5, 'round'],
  wcPan: [0.11, 0.06, 0.11, 'round'], floorDrain: [0.15, 0.03, 0.15], soilStack: [0.13, 0.12, 0.13, 'round'], gully: [0.24, 0.24, 0.24], manhole: [0.6, 0.75, 0.6, 'round'], rainChamber: [0.45, 0.7, 0.45, 'round'],
  sewer: [0.8, 1.2, 0.8, 'round'], soakaway: [1.6, 1, 1.6], extractFan: [0.18, 0.18, 0.08], cookerHood: [0.6, 0.12, 0.45], outletGrille: [0.18, 0.18, 0.03], roofFan: [0.6, 0.35, 0.6, 'round'], louvre: [0.9, 0.6, 0.08],
  airInlet: [0.4, 0.04, 0.04], heatSource: [0.45, 0.75, 0.32], radiator: [1, 0.5, 0.08], towelRadiator: [0.5, 1.1, 0.05], unitHeater: [0.7, 0.6, 0.5], gasMeter: [0.35, 0.4, 0.22],
};
/** Hang from their point or go down from it, instead of being centred on it. */
const BELOW = ['manhole', 'rainChamber', 'soakaway', 'sewer', 'earthRod', 'gully', 'waterHeater'];

function pointParts(p: ServicePoint): BufferGeometry[] {
  const body = BODIES[p.kind] ?? (kindOf(p.kind).wall ? [0.085, 0.085, 0.03] : [0.05, 0.05, 0.05, 'round']);
  const [w, h, d, round] = body;
  const g = round ? new CylinderGeometry(w / 2, w / 2, h, 20) : new BoxGeometry(w, h, d);
  // the back sits on the wall; a plan rotation r is -r in the world
  g.translate(0, BELOW.includes(p.kind) ? -h / 2 : 0, kindOf(p.kind).wall ? d / 2 : 0);
  g.applyMatrix4(new Matrix4().makeRotationY(-p.rotationY).setPosition(p.position.x, p.position.y, p.position.z));
  g.computeBoundingBox();
  const middle = g.boundingBox!.getCenter(new Vector3());
  return [around(g, middle, middle, Math.max(w, h, d) / 2, SMALL_FITTING)];
}

function paint(g: BufferGeometry, color: Color): void {
  const n = g.getAttribute('normal');
  const out = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const shade = 0.72 + 0.34 * n.getY(i) + 0.14 * n.getX(i) + 0.08 * n.getZ(i);
    out.set([color.r * shade, color.g * shade, color.b * shade], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(out, 3));
}
