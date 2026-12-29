import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  DoubleSide,
} from 'three';
import { buildItemPrims } from '../catalog/builders';
import { DEFAULT_WALL_MATERIAL_ID, findMaterial } from '../catalog/materials';
import { getCatalogItem } from '../catalog/registry';
import { splitWallIntoBoxes } from '../geometry/buildScene';
import { normalize, sub } from '../geometry/vec';
import { wallAngle, wallConnections, wallLength } from '../geometry/walls';
import { openingCenter } from '../geometry/openings';
import { loadAssetSceneAsync } from '../render3d/uploadedAssets';
import type { MaterialDef, Project } from '../types/model';

function matColor(materials: MaterialDef[], id: string | undefined, fallback: string): string {
  const m = findMaterial(materials, id);
  return m ? m.pbr?.baseColor ?? m.flatColor : fallback;
}

function std(color: string, roughness = 0.85, metalness = 0): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness });
}

/** Build a clean THREE scene from the project model (for GLTF export). */
export async function buildExportScene(project: Project): Promise<Group> {
  const root = new Group();
  root.name = project.name || 'FloorPlan';
  const materials = project.materials;
  const wallColor = matColor(materials, DEFAULT_WALL_MATERIAL_ID, '#f5f5f4');

  for (const floor of project.building.floors) {
    const fg = new Group();
    fg.name = floor.name;

    // walls
    const conn = wallConnections(floor.walls);
    for (const w of floor.walls) {
      const len = wallLength(w);
      if (len < 1e-3) continue;
      const dir = normalize(sub(w.end, w.start));
      const theta = wallAngle(w);
      const flags = conn.get(w.id) ?? { start: false, end: false };
      const ext = w.thickness / 2;
      const ops = floor.openings
        .filter((o) => o.hostWallId === w.id)
        .map((o) => ({ offset: o.offset, width: o.width, height: o.height, sillHeight: o.sillHeight }));
      const boxes = splitWallIntoBoxes(len, w.height, ops, flags.start ? ext : 0, flags.end ? ext : 0);
      for (const b of boxes) {
        const along = (b.along0 + b.along1) / 2;
        const boxLen = b.along1 - b.along0;
        const bh = b.y1 - b.y0;
        if (boxLen <= 1e-3 || bh <= 1e-3) continue;
        const mesh = new Mesh(new BoxGeometry(boxLen, bh, w.thickness), std(wallColor));
        mesh.position.set(w.start.x + dir.x * along, floor.elevation + (b.y0 + b.y1) / 2, w.start.y + dir.y * along);
        mesh.rotation.y = -theta;
        fg.add(mesh);
      }
    }

    // room floor slabs
    for (const r of floor.rooms) {
      if (r.boundary.length < 3) continue;
      const shape = new Shape();
      shape.moveTo(r.boundary[0].x, -r.boundary[0].y);
      for (let i = 1; i < r.boundary.length; i++) shape.lineTo(r.boundary[i].x, -r.boundary[i].y);
      shape.closePath();
      const mesh = new Mesh(
        new ShapeGeometry(shape),
        new MeshStandardMaterial({ color: matColor(materials, r.floorMaterialId, '#c8a06a'), roughness: 0.9, side: DoubleSide }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = floor.elevation + 0.01;
      fg.add(mesh);
    }

    // window glass
    const glass = matColor(materials, 'mat.glass.clear', '#bcd6e6');
    for (const o of floor.openings) {
      if (o.kind !== 'window') continue;
      const wall = floor.walls.find((w) => w.id === o.hostWallId);
      if (!wall) continue;
      const c = openingCenter(wall, o.offset);
      const mesh = new Mesh(
        new BoxGeometry(o.width, o.height, 0.03),
        new MeshStandardMaterial({ color: glass, transparent: true, opacity: 0.4, roughness: 0.1 }),
      );
      mesh.position.set(c.x, floor.elevation + o.sillHeight + o.height / 2, c.y);
      mesh.rotation.y = -wallAngle(wall);
      fg.add(mesh);
    }

    // items
    for (const it of floor.items) {
      const g = new Group();
      g.position.set(it.transform.position.x, floor.elevation + it.transform.position.y, it.transform.position.z);
      g.rotation.y = -it.transform.rotationY;
      g.scale.set(it.transform.scale.x, it.transform.scale.y, it.transform.scale.z);

      if (it.source.kind === 'uploaded') {
        try {
          const scene = (await loadAssetSceneAsync(it.source.assetId)).clone(true);
          const bb = new Box3().setFromObject(scene);
          scene.position.x -= (bb.min.x + bb.max.x) / 2;
          scene.position.y -= bb.min.y;
          scene.position.z -= (bb.min.z + bb.max.z) / 2;
          g.add(scene);
        } catch {
          // skip assets that can't be loaded
        }
      } else if (it.source.kind === 'catalog') {
        const def = getCatalogItem(it.source.catalogItemId);
        if (def) {
          for (const p of buildItemPrims(def, it, materials)) {
            const geo =
              p.geo === 'box'
                ? new BoxGeometry(...p.size)
                : p.geo === 'cyl'
                  ? new CylinderGeometry(p.r2 ?? p.size[0], p.size[0], p.size[1], 24)
                  : new SphereGeometry(p.size[0], 24, 16);
            const mesh = new Mesh(geo, std(p.color, p.rough ?? 0.8, p.metal ?? 0.05));
            mesh.position.set(...p.pos);
            if (p.rot) mesh.rotation.set(...p.rot);
            if (p.scale) mesh.scale.set(...p.scale);
            g.add(mesh);
          }
        }
      }
      fg.add(g);
    }

    root.add(fg);
  }
  return root;
}
