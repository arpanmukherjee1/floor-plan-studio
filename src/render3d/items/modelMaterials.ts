import { type BufferGeometry, Matrix4, Mesh, type Material, type MeshStandardMaterial, type Object3D } from 'three';
import type { CatalogDef, ModelSlotRule } from '../../catalog/defs/types';
import { findMaterial } from '../../catalog/materials';
import { getMaterial, metricBoxUV } from '../materials';
import { shareCorners } from '../materials/shareCorners';
import type { ItemLook } from './buildItemObject';
import { imagePixels } from './imagePixels';
import { splitGeometry, usesColour } from './modelPieces';
import { bakeRelief } from './reliefBake';

/**
 * Finishes for scanned models. Slots without an override keep the scan's own material. Overridden slots
 * get the project material on metric UVs, with the scan's folds and seams baked into the vertices so a
 * recoloured sofa still looks upholstered.
 */
export function applyModelMaterials(root: Object3D, def: CatalogDef, look: ItemLook): void {
  root.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const meshes: Mesh[] = [];
  root.traverse((o) => o instanceof Mesh && meshes.push(o));

  for (const mesh of meshes) {
    const scan = mesh.material as MeshStandardMaterial;
    const rules = (def.modelSlots ?? []).filter((r) => !r.material || scan.name.includes(r.material));
    // telling slots apart by colour means cutting the mesh finely, so only do it when it shows
    const changed = rules.some((r) => r.use || look.materialOverrides?.[r.slot]);
    if (rules.length === 0 || (usesColour(rules) && !changed)) {
      mesh.material = scanMaterial(scan, look);
      mesh.userData.slot = rules.at(-1)?.slot;
      continue;
    }
    // metres, relative to the model: what heights and metric UVs are measured in
    const toMetres = new Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld).premultiply(new Matrix4().makeScale(root.scale.x, root.scale.y, root.scale.z));
    const parent = mesh.parent!;
    parent.remove(mesh);
    for (const { rule, geometry } of slotPieces(mesh, scan, rules, toMetres, `${def.id}|${root.scale.toArray()}`)) {
      const wanted = findMaterial(look.materials, (rule && look.materialOverrides?.[rule.slot]) ?? rule?.use);
      const piece = new Mesh(geometry, wanted ? getMaterial(wanted, look.quality, true) : scanMaterial(scan, look));
      if (wanted && !wanted.transparent && !wanted.pbr?.emissive) refinish(piece, scan, toMetres);
      piece.name = piece.userData.slot = rule?.slot ?? 'fixed';
      piece.castShadow = !wanted?.transparent && !wanted?.pbr?.emissive;
      piece.receiveShadow = true;
      piece.matrix.copy(mesh.matrix).decompose(piece.position, piece.quaternion, piece.scale);
      parent.add(piece);
    }
  }
}

const pieceCache = new Map<string, { rule: ModelSlotRule | null; geometry: BufferGeometry }[]>();

function slotPieces(mesh: Mesh, scan: MeshStandardMaterial, rules: ModelSlotRule[], toMetres: Matrix4, key: string) {
  const id = `${key}|${mesh.name}|${scan.name}`;
  let pieces = pieceCache.get(id);
  if (!pieces) {
    pieces = splitGeometry(mesh.geometry, rules, toMetres, scan.map ? imagePixels(scan.map) : null);
    pieceCache.set(id, pieces);
  }
  return pieces;
}

const refinished = new WeakMap<BufferGeometry, BufferGeometry>();

function refinish(piece: Mesh, scan: MeshStandardMaterial, toMetres: Matrix4): void {
  let g = refinished.get(piece.geometry);
  if (!g) {
    const inMetres = piece.geometry.clone().applyMatrix4(toMetres);
    g = shareCorners(metricBoxUV(bakeRelief(inMetres, scan)).applyMatrix4(toMetres.clone().invert()));
    refinished.set(piece.geometry, g);
  }
  piece.geometry = g;
  piece.material = shadedMaterial(piece.material as Material);
}

const shaded = new WeakMap<Material, Material>();

/** The project material, darkened by the baked creases. */
function shadedMaterial(m: Material): Material {
  let s = shaded.get(m);
  if (!s) {
    s = m.clone();
    s.vertexColors = true;
    shaded.set(m, s);
  }
  return s;
}

const flatScans = new WeakMap<Material, Material>();

/** Flat view shows scans unlit in their average colour, like every other flat material. */
function scanMaterial(scan: MeshStandardMaterial, look: ItemLook): Material {
  if (look.quality !== 'flat') return scan;
  let m = flatScans.get(scan);
  if (!m) {
    const [r, g, b] = scan.map ? imagePixels(scan.map).average() : [200, 200, 196];
    const hex = '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    m = getMaterial({ id: scan.name, name: scan.name, kind: 'flat', flatColor: hex }, 'flat', true);
    flatScans.set(scan, m);
  }
  return m;
}
