import { createRoot, extend } from '@react-three/fiber';
import * as THREE from 'three';
import { type BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, type WebGLRenderer } from 'three';
import { findMaterial } from '../catalog/materials';
import { getMaterial } from '../render3d/materials';
import { GROUND_Y } from '../site/constants';
import { Facade3D } from '../site/facade/Facade3D';
import { Fences3D } from '../site/fences/Fences3D';
import { groundOutlines } from '../site/geometry/buildingOutline';
import { boundsOf } from '../site/geometry/polygon';
import { SolidBuilder } from '../site/mesh/solid';
import { FloorBands3D, Plinth3D } from '../site/roof/Plinth3D';
import { Roof3D } from '../site/roof/Roof3D';
import { Zones3D } from '../site/zones/Zones3D';
import { Markings, Members } from '../structures/Structure3D';
import type { Project, SiteZone, Vec2 } from '../types/model';

const MARGIN = 3; // m of ground round the house and garden
const FAR = 45; // m, streets reach further out than the plot
const MAX_COPIES = 400; // more than this are leaves or pebbles, too heavy for a file; what they cover stays

extend(THREE as unknown as Parameters<typeof extend>[0]);

/** Garden, plinth and roof for the GLB export: the live view's own components, rendered once without a screen. */
export async function buildExportSite(project: Project): Promise<Group> {
  const { site, building, materials } = project;
  const props = { materials, quality: 'realistic' as const };
  // r3f only needs something to call; nothing is ever drawn
  const renderer = { render() {}, setSize() {}, setPixelRatio() {}, dispose() {}, forceContextLoss() {}, shadowMap: {}, xr: { addEventListener() {}, removeEventListener() {} } };
  const root = createRoot(document.createElement('canvas'));
  await root.configure({ gl: () => renderer as unknown as WebGLRenderer, frameloop: 'never', size: { width: 1, height: 1, top: 0, left: 0 } });
  const live = await new Promise<Group>((resolve) => {
    root.render(
      <group ref={(g) => void (g && resolve(g))}>
        <group name="Garden">
          <Zones3D zones={site.zones} night={false} {...props} />
          <Fences3D fences={site.fences} {...props} />
        </group>
        <group name="Base">
          <Facade3D site={site} building={building} {...props} />
          <Plinth3D building={building} quality="realistic" />
          <FloorBands3D building={building} upTo={building.floors.length} roofed={site.roof.kind !== 'none'} facade={findMaterial(materials, site.facadeMaterialId)} quality="realistic" />
        </group>
        <group name="Roof">
          <Roof3D site={site} building={building} {...props} />
        </group>
        <group name="Structure">
          {building.floors.map((f) => f.structure?.length ? <Members key={f.id} floor={f} members={f.structure} {...props} /> : null)}
          <Markings markings={site.markings ?? []} zones={site.zones} floors={building.floors} quality="realistic" />
        </group>
      </group>,
    );
  });
  // copied, because unmounting disposes what React made
  const out = plainCopy(live) as Group;
  out.name = 'Site';
  root.unmount();
  const ground = groundPatch(project);
  if (ground) out.add(ground);
  return out;
}

/** Copy of an object tree in which instanced meshes became ordinary ones; many programs can't read instances. */
function plainCopy(o: Group | Mesh): Group | Mesh {
  if (o instanceof InstancedMesh) {
    const copies = new Group();
    const m = new Matrix4();
    const geometry = ((o.userData.light as BufferGeometry | undefined) ?? o.geometry).clone();
    for (let i = 0; i < (o.count > MAX_COPIES ? 0 : o.count); i++) {
      o.getMatrixAt(i, m);
      const mesh = new Mesh(geometry, o.material);
      mesh.applyMatrix4(m);
      copies.add(mesh);
    }
    return copies;
  }
  const copy = o instanceof Mesh ? new Mesh(o.geometry.clone(), o.material) : new Group();
  copy.name = o.name;
  copy.position.copy(o.position);
  copy.quaternion.copy(o.quaternion);
  copy.scale.copy(o.scale);
  for (const child of o.children) copy.add(plainCopy(child as Group | Mesh));
  return copy;
}

/** Rectangle of lawn or paving under the plot, in place of the live view's endless disc. */
function groundPatch({ site, building, materials }: Project): Mesh | null {
  const house = groundOutlines(building).flat();
  const painted = (site.markings ?? []).flatMap((m) => m.points);
  const near = (p: Vec2) => painted.length > 0 || Math.hypot(p.x - (house[0]?.x ?? 0), p.y - (house[0]?.y ?? 0)) < FAR;
  const points = [...house, ...site.zones.flatMap((z: SiteZone) => z.boundary), ...site.fences.flatMap((f) => f.points), ...painted].filter(near);
  if (!points.length) return null;
  const b = boundsOf(points);
  const [x0, x1, y0, y1] = [b.minX - MARGIN, b.maxX + MARGIN, b.minY - MARGIN, b.maxY + MARGIN];
  const solid = new SolidBuilder();
  const pools = site.zones.filter((z) => z.kind === 'pool' && z.boundary.length > 2).map((z) => z.boundary);
  solid.flat([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], GROUND_Y, {}, pools);
  const mesh = new Mesh(solid.build(), getMaterial(findMaterial(materials, site.groundMaterialId), 'realistic'));
  mesh.name = 'Ground';
  return mesh;
}
