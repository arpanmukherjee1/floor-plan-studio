import { useEffect, useMemo } from 'react';
import { ACESFilmicToneMapping } from 'three';
import { Canvas } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import { wallCollisionSegments } from '../geometry/collision';
import { polygonCentroid } from '../geometry/rooms';
import { useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import type { Floor } from '../types/model';
import { useIsDark } from '../render2d/colors';
import { Lighting } from './env/Lighting';
import { Walls3D } from './Walls3D';
import { Rooms3D } from './Rooms3D';
import { Openings3D } from './Openings3D';
import { Items3D } from './Items3D';
import { Notes3D } from './Notes3D';
import { CameraBridge, cameraBridge } from './cameras/cameraBridge';
import { texturesReady } from './materials';
import { OrbitCamera } from './cameras/OrbitCamera';
import { FirstPersonControls } from './cameras/FirstPersonControls';

function bounds(floors: Floor[]) {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  let has = false;
  for (const f of floors)
    for (const w of f.walls)
      for (const p of [w.start, w.end]) {
        minX = Math.min(minX, p.x);
        minZ = Math.min(minZ, p.y);
        maxX = Math.max(maxX, p.x);
        maxZ = Math.max(maxZ, p.y);
        has = true;
      }
  if (!has) return { cx: 0, cz: 0, size: 6 };
  return {
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    size: Math.max(maxX - minX, maxZ - minZ, 4),
  };
}

/**
 * A pleasant first-person spawn: stand near the back of the largest room (or, lacking a
 * detected room, the wall bounds) and look across its longer axis for depth — not into a wall.
 */
function fpSpawn(floor: Floor | undefined): { start: [number, number]; look: [number, number] } {
  // Pick the region: largest room polygon, else the wall bounding box.
  let pts: { x: number; y: number }[] = [];
  let center: { x: number; y: number } | null = null;
  if (floor && floor.rooms.length) {
    const room = floor.rooms.reduce((a, b) => (b.areaSqm > a.areaSqm ? b : a));
    pts = room.boundary;
    center = polygonCentroid(room.boundary);
  } else if (floor) {
    for (const w of floor.walls) pts.push(w.start, w.end);
  }
  if (pts.length === 0) return { start: [0, 0], look: [1, 0] };

  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minZ = Math.min(minZ, p.y);
    maxX = Math.max(maxX, p.x);
    maxZ = Math.max(maxZ, p.y);
  }
  const c = center ?? { x: (minX + maxX) / 2, y: (minZ + maxZ) / 2 };
  const wide = maxX - minX >= maxZ - minZ;
  const look: [number, number] = wide ? [1, 0] : [0, 1];
  const halfLen = (wide ? maxX - minX : maxZ - minZ) / 2;
  const back = Math.max(0, halfLen - 0.7);
  return { start: [c.x - look[0] * back, c.y - look[1] * back], look };
}

export function Scene3D() {
  const quality = useViewStore((s) => s.threeD.quality);
  const cameraMode = useViewStore((s) => s.threeD.cameraMode);
  const showAll = useViewStore((s) => s.threeD.showAllFloors);
  const showRoof = useViewStore((s) => s.threeD.showRoof);
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const building = useProjectStore((s) => s.doc.building);
  const materials = useProjectStore((s) => s.doc.materials);
  const tool = useSelectionStore((s) => s.tool);
  const addNote = useProjectStore((s) => s.addNote);
  const setTool = useSelectionStore((s) => s.setTool);
  const dark = useIsDark();

  useEffect(() => {
    let live = true;
    void texturesReady().then(() => live && (cameraBridge.ready = true));
    return () => {
      live = false;
      cameraBridge.ready = false;
    };
  }, []);

  const activeFloor = building.floors.find((f) => f.id === activeFloorId) ?? building.floors[0];
  const floors = showAll ? building.floors : activeFloor ? [activeFloor] : [];

  const b = useMemo(() => bounds(floors), [floors]);
  const segments = useMemo(
    () => (activeFloor ? wallCollisionSegments(activeFloor.walls, activeFloor.openings) : []),
    [activeFloor],
  );

  const fp = useMemo(() => fpSpawn(activeFloor), [activeFloor]);
  const elev = activeFloor?.elevation ?? 0;
  const eyeY = elev + 1.6;
  const orbitTarget: [number, number, number] = [b.cx, elev + 1, b.cz];
  const orbitInitial: [number, number, number] = [b.cx + b.size, elev + b.size * 0.9 + 2, b.cz + b.size];

  const bg = quality === 'realistic' ? '#aacbe6' : dark ? '#15181d' : '#e9edf2';
  const ground = quality === 'realistic' ? '#c4cbbf' : dark ? '#23272e' : '#d6dbe2';

  return (
    <div data-testid="scene-3d" className="relative h-full w-full">
      <Canvas
        shadows={quality === 'realistic'}
        dpr={[1, 2]}
        camera={{ position: orbitInitial, fov: 55, near: 0.05, far: 400 }}
        gl={{
          antialias: true,
          toneMapping: ACESFilmicToneMapping,
          toneMappingExposure: quality === 'realistic' ? 1.1 : 1,
        }}
      >
        <color attach="background" args={[bg]} />
        <CameraBridge />
        <Lighting quality={quality} />

        {/* ground */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[b.cx, -0.02, b.cz]} receiveShadow>
          <planeGeometry args={[400, 400]} />
          {quality === 'realistic' ? (
            <meshStandardMaterial color={ground} roughness={1} />
          ) : (
            <meshBasicMaterial color={ground} />
          )}
        </mesh>

        {/* Soft contact shadows ground furniture; far<ceiling so it captures items, not the roof. */}
        {quality === 'realistic' && (
          <ContactShadows
            position={[b.cx, elev + 0.035, b.cz]}
            scale={Math.max(b.size * 2.4, 12)}
            resolution={512}
            far={2.3}
            blur={2.6}
            opacity={0.55}
            color="#2c2620"
            frames={1}
          />
        )}

        {floors.map((f) => (
          <group key={f.id}>
            <Rooms3D
              floor={f}
              materials={materials}
              quality={quality}
              showCeiling={cameraMode === 'firstPerson' || showRoof}
            />
            <Walls3D floor={f} materials={materials} quality={quality} />
            <Openings3D floor={f} materials={materials} quality={quality} />
            <Items3D floor={f} materials={materials} quality={quality} />
            <Notes3D floor={f} />
          </group>
        ))}

        {/* invisible catcher to drop notes onto the floor in 3D note mode */}
        {tool === 'note' && activeFloor && (
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[b.cx, elev + 0.03, b.cz]}
            onClick={(e) => {
              e.stopPropagation();
              addNote(activeFloor.id, { position: { x: e.point.x, y: e.point.z }, title: 'Note', body: '' });
              setTool('select');
            }}
          >
            <planeGeometry args={[400, 400]} />
            <meshBasicMaterial transparent opacity={0} />
          </mesh>
        )}

        {cameraMode === 'orbit' ? (
          <OrbitCamera target={orbitTarget} initial={orbitInitial} />
        ) : (
          <FirstPersonControls segments={segments} eyeY={eyeY} start={fp.start} look={fp.look} />
        )}
      </Canvas>
    </div>
  );
}
