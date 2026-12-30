/** The live 3D view: puts the building, site, lighting, cameras and overlays together. */
import { useEffect, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { PCFShadowMap, type PerspectiveCamera } from 'three';
import { columnSegments, wallCollisionSegments } from '../geometry/collision';
import { stepsOf } from '../geometry/steps';
import { wellsOf } from '../geometry/stairwell';
import { useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import { Site3D } from '../site/Site3D';
import { ScanUnderlay3D } from '../scan/ScanUnderlay3D';
import { AnimationDriver } from '../animation/AnimationDriver';
import { FilmBar } from '../animation/FilmBar';
import { useFilmSite } from '../animation/films/useFilmSite';
import { Services3D } from '../services/Services3D';
import { Structure3D } from '../structures/Structure3D';
import { CameraBridge } from './cameras/cameraBridge';
import { CameraRange } from './cameras/CameraRange';
import { useCameraStore } from './cameras/cameraStore';
import { FirstPersonControls, paceFor } from './cameras/FirstPersonControls';
import { OrbitCamera } from './cameras/OrbitCamera';
import { RememberCamera } from './cameras/RememberCamera';
import { TouchStick } from './cameras/TouchStick';
import { EYE_HEIGHT, planBounds, walkStart } from './cameras/viewpoints';
import { EditLayer } from './edit/EditLayer';
import { Items3D } from './items/Items3D';
import { Lighting } from './lighting/Lighting';
import { LightingPanel } from './lighting/LightingPanel';
import { installRoomShader } from './lighting/roomShader';
import { preloadSky } from './lighting/skyTexture';
import { Notes3D } from './Notes3D';
import { PhotoView } from './photo/PhotoView';
import { BuildingShell } from './shell/BuildingShell';

installRoomShader();
preloadSky(useProjectStore.getState().doc.site.sky);

export function Scene3D() {
  const { quality, cameraMode, showAllFloors, showRoof } = useViewStore((s) => s.threeD);
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const { building, materials, site: ownSite } = useProjectStore((s) => s.doc);
  const site = useFilmSite(ownSite);
  const tool = useSelectionStore((s) => s.tool);

  const activeFloor = building.floors.find((f) => f.id === activeFloorId) ?? building.floors[0];
  // storeys below the active one stay: an upper storey would hang in the air without them
  const floors = useMemo(
    () => (showAllFloors ? building.floors : building.floors.slice(0, building.floors.indexOf(activeFloor) + 1)),
    [showAllFloors, building.floors, activeFloor],
  );
  const bounds = useMemo(() => planBounds(showAllFloors ? floors : [activeFloor], site), [showAllFloors, floors, activeFloor, site]);
  const segments = useMemo(
    () => (activeFloor ? [...wallCollisionSegments(activeFloor.walls, activeFloor.openings), ...columnSegments(activeFloor.structure)] : []),
    [activeFloor],
  );
  const walk = useMemo(() => walkStart(activeFloor, site), [activeFloor, site]);

  const steps = useMemo(() => stepsOf(activeFloor?.structure), [activeFloor?.structure]);

  const covered = cameraMode === 'firstPerson' || showRoof;
  const elevation = activeFloor?.elevation ?? 0;
  const { cx, cz, size } = bounds;
  const orbitStart: [number, number, number] = [cx + size * 0.75, elevation + size * 0.75 + 2, cz + size];

  return (
    <div data-testid="scene-3d" className="relative h-full w-full">
      <Canvas
        shadows={{ type: PCFShadowMap }}
        dpr={1} // FrameLoop picks the resolution
        camera={{ position: orbitStart, fov: 60, near: 0.05, far: 400 }}
        gl={{ antialias: quality === 'flat', powerPreference: 'high-performance' }}
      >
        {quality === 'flat' && <color attach="background" args={['#c9dcea']} />}
        <CameraBridge />
        <RememberCamera />
        <FieldOfView />
        <CameraRange />
        <Lighting quality={quality} site={site} floors={floors} activeFloor={activeFloor} covered={covered} />

        <EditLayer>
          <Site3D site={site} building={building} floors={floors} materials={materials} quality={quality} showRoof={covered} />
          {floors.map((f) => (
            <group key={f.id}>
              <BuildingShell floor={f} materials={materials} site={site} quality={quality} showCeiling={covered || f !== floors[floors.length - 1]} wells={wellsOf(building, f)} />
              <Items3D floor={f} materials={materials} quality={quality} />
              <ScanUnderlay3D floor={f} />
            </group>
          ))}
          <Structure3D />
          <group userData={{ stage: 'services' }}>
            <Services3D />
          </group>
        </EditLayer>
        <AnimationDriver />
        {tool === 'note' && activeFloor && <NoteCatcher floorId={activeFloor.id} y={elevation + 0.03} />}

        {cameraMode === 'orbit' ? (
          <OrbitCamera target={[cx, elevation + 1, cz]} initial={orbitStart} floorY={elevation} reach={Math.max(90, size * 2.2)} />
        ) : (
          <FirstPersonControls segments={segments} eyeY={elevation + EYE_HEIGHT} start={walk.start} look={walk.look} steps={steps} pace={paceFor(size)} />
        )}
      </Canvas>
      {cameraMode === 'firstPerson' && <TouchStick />}
      <Notes3D floors={floors} />
      <LightingPanel />
      <PhotoView />
      <FilmBar />
    </div>
  );
}

function FieldOfView() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const fov = useCameraStore((s) => s.fov);
  useEffect(() => {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }, [camera, fov]);
  return null;
}

/** Invisible floor that turns a click into a pinned note while the note tool is on. */
function NoteCatcher({ floorId, y }: { floorId: string; y: number }) {
  const addNote = useProjectStore((s) => s.addNote);
  const setTool = useSelectionStore((s) => s.setTool);
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, y, 0]}
      userData={{ helper: true }}
      onClick={(e) => {
        e.stopPropagation();
        addNote(floorId, { position: { x: e.point.x, y: e.point.z }, title: 'Note', body: '' });
        setTool('select');
      }}
    >
      <planeGeometry args={[1000, 1000]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}
