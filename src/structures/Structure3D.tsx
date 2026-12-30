import { useEffect, useMemo } from 'react';
import { findMaterial } from '../catalog/materials';
import { ACCENT } from '../render3d/edit/helperStyle';
import { decalMaterial, getMaterial } from '../render3d/materials';
import { useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { useViewStore } from '../state/viewStore';
import type { EntityRef, Floor, MaterialDef, Quality, SiteZone, StructuralMember, SurfaceMarking } from '../types/model';
import { buildMarkings } from './mesh/markingGeometry';
import { buildMembers } from './mesh/memberGeometry';

/** Structural members and painted markings in 3D. Members of one material and storey are one mesh, as are markings of one colour. */

const NONE: never[] = [];

export function Structure3D() {
  const { building, site, materials } = useProjectStore((s) => s.doc);
  const { quality, showAllFloors } = useViewStore((s) => s.threeD);
  const showStructure = useViewStore((s) => s.showStructure);
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const active = Math.max(0, building.floors.findIndex((f) => f.id === activeFloorId));
  const floors = useMemo(() => (showAllFloors ? building.floors : building.floors.slice(0, active + 1)), [building.floors, showAllFloors, active]);
  return (
    <>
      {showStructure && floors.map((f) => f.structure?.length ? <Members key={f.id} floor={f} members={f.structure} materials={materials} quality={quality} /> : null)}
      <Markings markings={site.markings ?? NONE} zones={site.zones} floors={floors} quality={quality} />
    </>
  );
}

const underground = (m: StructuralMember): boolean => m.kind === 'footing' || m.kind === 'stripFooting';

export function Members({ floor, members, materials, quality }: { floor: Pick<Floor, 'elevation'>; members: StructuralMember[]; materials: MaterialDef[]; quality: Quality }) {
  const meshes = useMemo(() => {
    const byMaterial = new Map<string, StructuralMember[]>();
    for (const m of members) if (!underground(m)) byMaterial.set(m.materialId, [...(byMaterial.get(m.materialId) ?? []), m]);
    return [...byMaterial].map(([materialId, list]) => {
      const { geometry, memberAt } = buildMembers(list);
      return { materialId, geometry, refAt: (face: number): EntityRef | null => { const m = memberAt(face); return m ? { type: 'member', id: m.id } : null; } };
    });
  }, [members]);
  useEffect(() => () => meshes.forEach((m) => m.geometry.dispose()), [meshes]);
  return (
    <group position-y={floor.elevation}>
      {meshes.map((m) => {
        const def = findMaterial(materials, m.materialId);
        const lit = !def?.pbr?.emissive && !def?.transparent;
        return <mesh key={m.materialId} geometry={m.geometry} material={getMaterial(def, quality)} castShadow={lit} receiveShadow={lit} userData={{ refAt: m.refAt }} />;
      })}
      <Chosen members={members} />
    </group>
  );
}

/** Selected members, tinted. */
function Chosen({ members }: { members: StructuralMember[] }) {
  const selection = useSelectionStore((s) => s.selection);
  const geometry = useMemo(() => {
    const ids = new Set(selection.filter((r) => r.type === 'member').map((r) => r.id));
    const chosen = members.filter((m) => ids.has(m.id) && !underground(m));
    return chosen.length ? buildMembers(chosen.map((m) => ({ ...m, section: { ...m.section, w: m.section.w + 0.012, d: m.section.d + 0.012 } }))).geometry : null;
  }, [members, selection]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} userData={{ helper: true }} renderOrder={5}>
      <meshBasicMaterial color={ACCENT} transparent opacity={0.45} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

export function Markings({ markings, zones, floors, quality }: { markings: SurfaceMarking[]; zones: SiteZone[]; floors: Floor[]; quality: Quality }) {
  // heights are all that matters of the storeys here; furniture moving about must not rebuild the lines
  const heights = floors.map((f) => `${f.id}:${f.elevation}`).join();
  const meshes = useMemo(() => {
    const shown = markings.filter((m) => !m.floorId || floors.some((f) => f.id === m.floorId));
    return buildMarkings(shown, zones, floors);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `heights` stands for floors
  }, [markings, zones, heights]);
  useEffect(() => () => meshes.forEach((m) => m.geometry.dispose()), [meshes]);
  return (
    <group>
      {meshes.map((m) => (
        <mesh
          key={m.color}
          geometry={m.geometry}
          material={decalMaterial(m.color, quality)}
          receiveShadow
          userData={{ refAt: (face: number): EntityRef | null => { const x = m.markingAt(face); return x ? { type: 'marking', id: x.id } : null; } }}
        />
      ))}
    </group>
  );
}
