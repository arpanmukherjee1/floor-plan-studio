/** The sky (background and outdoor ambient light) and the sun with shadows fitted to the plot. */
import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Color, Shape, Vector3, type DataTexture, type DirectionalLight } from 'three';
import type { Floor, Site } from '../../types/model';
import { outdoorExposure } from './exposure';
import { lightingState } from './lightingStore';
import { buildSky } from './skyTexture';
import { sunState, type SunState } from './sunPosition';

const SHADOW_MARGIN = 5; // m around the building, so trees and fences cast too
const SHADOW_HEADROOM = 5; // m above the top floor, for roofs and trees

export function SkyAndSun({ site, floors, covered }: { site: Site; floors: Floor[]; covered: boolean }) {
  const sun = useMemo(
    () => sunState(site.timeOfDay, site.northDeg, site.sky),
    [site.timeOfDay, site.northDeg, site.sky],
  );
  useSky(site, sun);
  return (
    <>
      <Sun sun={sun} floors={floors} />
      {covered && floors.map((f) => <RoofBlocker key={f.id} floor={f} />)}
    </>
  );
}

function useSky(site: Site, sun: SunState) {
  const scene = useThree((s) => s.scene);
  const current = useRef<DataTexture | null>(null);
  useEffect(() => {
    let live = true;
    const apply = () =>
      buildSky(site.sky, sun)
        .then((sky) => {
          if (!live) return sky.dispose();
          scene.background = scene.environment = sky;
          current.current?.dispose();
          current.current = sky;
          lightingState.outdoors = { exposure: outdoorExposure(sun), balance: [1, 1, 1] };
          lightingState.skyReady = lightingState.dirty = true;
          lightingState.skyPending = false;
        })
        .catch((e: unknown) => {
          console.warn('[sky]', e);
          if (live) scene.background = new Color('#a9c4dc');
          lightingState.skyReady = true;
          lightingState.skyPending = false;
        });
    lightingState.skyPending = true;
    // dragging the time slider: rebuild when it rests for a moment. A film never rests, and asks one sky at a time.
    const timer = setTimeout(apply, current.current && !lightingState.filming ? 120 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [scene, site.sky, sun]);
  useEffect(
    () => () => {
      // Fast mode may have put its own background there already.
      if (scene.background === current.current) scene.background = null;
      scene.environment = null;
      current.current?.dispose();
      current.current = null;
      lightingState.skyReady = false;
    },
    [scene],
  );
}

function Sun({ sun, floors }: { sun: SunState; floors: Floor[] }) {
  const light = useRef<DirectionalLight>(null);
  const box = useMemo(() => {
    const min = new Vector3(Infinity, -0.5, Infinity);
    const max = new Vector3(-Infinity, 3, -Infinity);
    for (const f of floors) {
      max.y = Math.max(max.y, f.elevation + f.height + SHADOW_HEADROOM);
      min.y = Math.min(min.y, f.elevation - 0.5);
      for (const w of f.walls)
        for (const p of [w.start, w.end]) {
          min.x = Math.min(min.x, p.x - SHADOW_MARGIN);
          min.z = Math.min(min.z, p.y - SHADOW_MARGIN);
          max.x = Math.max(max.x, p.x + SHADOW_MARGIN);
          max.z = Math.max(max.z, p.y + SHADOW_MARGIN);
        }
    }
    return min.x > max.x ? { min: new Vector3(-8, -0.5, -8), max: new Vector3(8, 6, 8) } : { min, max };
  }, [floors]);

  useEffect(() => {
    const l = light.current;
    if (!l) return;
    const center = box.min.clone().add(box.max).multiplyScalar(0.5);
    const dir = new Vector3(...sun.direction);
    const reach = box.min.distanceTo(box.max) / 2 + 2;
    l.target.position.copy(center);
    l.position.copy(center).addScaledVector(dir, reach);
    l.target.updateMatrixWorld();
    l.updateMatrixWorld();
    // Smallest frustum around the box, as seen from the sun.
    const cam = l.shadow.camera;
    cam.position.copy(l.position);
    cam.lookAt(center);
    cam.updateMatrixWorld();
    cam.left = cam.bottom = Infinity;
    cam.right = cam.top = -Infinity;
    for (let i = 0; i < 8; i++) {
      const p = new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      p.applyMatrix4(cam.matrixWorldInverse);
      cam.left = Math.min(cam.left, p.x);
      cam.right = Math.max(cam.right, p.x);
      cam.bottom = Math.min(cam.bottom, p.y);
      cam.top = Math.max(cam.top, p.y);
    }
    cam.near = 0.5;
    cam.far = reach * 2;
    cam.updateProjectionMatrix();
    lightingState.dirty = true;
  }, [sun, box]);

  const color = useMemo(() => new Color(...sun.color), [sun]);
  return (
    <directionalLight
      ref={light}
      name="sun"
      color={color}
      intensity={sun.irradiance}
      castShadow
      shadow-mapSize={[4096, 4096]}
      shadow-radius={1.6}
      shadow-bias={-0.0002}
      shadow-normalBias={0.02}
    />
  );
}

/**
 * Casts the shadow of the ceiling. Invisible: it only guarantees that no sun falls through ceilings,
 * whatever geometry the building shell uses for them.
 */
function RoofBlocker({ floor }: { floor: Floor }) {
  const shapes = useMemo(
    () =>
      floor.rooms
        .filter((r) => r.boundary.length >= 3)
        .map((r) => new Shape(r.boundary.map((p) => new Vector3(p.x, -p.y, 0) as never))),
    [floor.rooms],
  );
  if (!shapes.length) return null;
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, floor.elevation + floor.height + 0.01, 0]}
      castShadow
      userData={{ helper: true, stage: 'roof' }}
      raycast={() => null}
    >
      <extrudeGeometry args={[shapes, { depth: 0.05, bevelEnabled: false }]} />
      <meshBasicMaterial colorWrite={false} depthWrite={false} />
    </mesh>
  );
}
