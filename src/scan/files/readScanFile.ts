import { Color, Mesh, Texture, Vector3, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute, type Material, type Object3D } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { newId } from '../../lib/id';
import { vertexNormals } from '../capture/meshOps';
import type { MarkerKind, RoomScan, ScanMarker, ScanMesh } from '../types';
import { orientScan, type UpAxis } from './orientScan';
import type { ScanExtras } from './writeScanFile';

/**
 * Opens a scan file: our own .fpscan/GLB with all its data, or a mesh from any other scanner (GLB, OBJ, PLY),
 * which is checked for up axis, units and inside-out faces first.
 */

export interface LoadedScan {
  scan: RoomScan;
  notes: string[];
}

export const SCAN_FILE_TYPES = '.fpscan,.glb,.gltf,.obj,.ply,.txt';

export async function readScanFile(file: File, options: { up?: UpAxis } = {}): Promise<LoadedScan> {
  const bytes = await file.arrayBuffer();
  const kind = sniff(bytes);
  if (!kind) throw new Error('This file is not a scan. Use a GLB, OBJ or PLY mesh, or a scan saved by this app.');
  const base = { name: file.name.replace(/(\.fpscan)?\.\w+$/, ''), source: 'file' as const, capturedAt: new Date(file.lastModified || Date.now()).toISOString() };

  if (kind === 'glb') {
    const { object, extras, sightLines, labels } = await readGlb(bytes);
    const mesh = await toScanMesh(object);
    if (extras) return { scan: { ...extras, mesh, sightLines: sightLines ?? undefined }, notes: [] };
    const before = upright(mesh);
    const { notes } = orientScan(mesh, { up: options.up, yUpIsStandard: true });
    return { scan: { ...base, mesh, markers: before.same() ? labels : [], path: [] }, notes };
  }
  const mesh = await toScanMesh(kind === 'ply' ? readPly(bytes) : new OBJLoader().parse(new TextDecoder().decode(bytes)));
  const { notes } = orientScan(mesh, { up: options.up, yUpIsStandard: false });
  return { scan: { ...base, mesh, markers: [], path: [] }, notes };
}

/** Marker positions are only usable when the mesh was not turned or scaled. */
function upright(mesh: ScanMesh) {
  const first = mesh.positions.slice(0, 3);
  return { same: () => first.every((v, i) => v === mesh.positions[i]) };
}

/** By content, because phones and mail programs rename files. */
function sniff(bytes: ArrayBuffer): 'glb' | 'ply' | 'obj' | null {
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 4096));
  if (head.startsWith('glTF') || /^\s*\{[\s\S]*"asset"/.test(head)) return 'glb';
  if (head.startsWith('ply')) return 'ply';
  return /^\s*(#|v |vn |vt |o |g |mtllib )/m.test(head) ? 'obj' : null;
}

async function readGlb(bytes: ArrayBuffer) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let gltf;
  try {
    gltf = await loader.parseAsync(bytes, '');
  } catch (e) {
    const draco = String(e).includes('DRACO');
    throw new Error(draco ? 'This GLB is Draco-compressed. Export it again without compression.' : 'This 3D file could not be read.');
  }
  const extras = (gltf.parser.json.asset?.extras?.fpScan ?? null) as ScanExtras | null;
  const lines = extras?.sightLines === undefined ? null : ((await gltf.parser.getDependency('accessor', extras.sightLines)) as BufferAttribute);
  // other scanners (and Room LiDAR) store markers as named empty nodes
  const labels = gltf.scene.children
    .filter((o) => o.name && !o.children.length && !(o as Mesh).isMesh)
    .map((o): ScanMarker => ({ id: newId(), label: o.name, kind: markerKind(o.name), position: o.position.toArray() }));
  gltf.scene.updateMatrixWorld(true);
  return { object: gltf.scene as Object3D, extras, sightLines: lines?.array as Float32Array | undefined, labels };
}

function readPly(bytes: ArrayBuffer): Object3D {
  const geometry = new PLYLoader().parse(bytes);
  if (!geometry.index) throw new Error('This file has points but no surface. Export the scan as a mesh, GLB works best.');
  return new Mesh(geometry);
}

export function markerKind(label: string): MarkerKind {
  if (/door|entry|entrance/i.test(label)) return 'door';
  if (/window/i.test(label)) return 'window';
  return /table|bed|sofa|couch|chair|desk|wardrobe|cupboard|shelf|fridge|stand|lamp|plant/i.test(label) ? 'furniture' : 'other';
}

/** Merge every mesh into one, keeping only vertices in use, with colours sampled from textures. */
async function toScanMesh(root: Object3D): Promise<ScanMesh> {
  root.updateMatrixWorld(true);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const groups: ScanMesh['groups'] = [];
  const sheets: Texture[] = [];
  let coloured = false;
  const pixels = new Map<Texture, ReturnType<typeof readPixels>>();

  root.traverse((node) => {
    const m = node as Mesh<BufferGeometry, Material | Material[]>;
    if (!m.isMesh) return;
    const g = m.geometry;
    const { position, uv, normal, color, _rgb: rgb } = g.attributes as Record<string, BufferAttribute | InterleavedBufferAttribute>;
    const materials = Array.isArray(m.material) ? m.material : [m.material];
    const all = { start: 0, count: g.index?.count ?? position.count, materialIndex: 0 };
    const faceNormals = normal ? null : vertexNormals(Float32Array.from(position.array), g.index?.array ?? Uint32Array.from({ length: position.count }, (_, i) => i));
    const flipped = m.matrixWorld.determinant() < 0;
    const normalMatrix = m.normalMatrix.getNormalMatrix(m.matrixWorld);
    const p = new Vector3();
    for (const part of g.groups.length && Array.isArray(m.material) ? g.groups : [all]) {
      const material = materials[part.materialIndex ?? 0] as Material & { map?: Texture | null; color?: Color };
      const map = uv && material.map ? material.map : null;
      if (map && !pixels.has(map)) pixels.set(map, readPixels(map));
      const image = map ? pixels.get(map) : null;
      let page = -1;
      if (map) {
        page = sheets.indexOf(map);
        if (page < 0) page = sheets.push(map) - 1;
      }
      const used = new Map<number, number>();
      const start = indices.length;
      for (let k = part.start; k < Math.min(part.start + part.count, all.count); k++) {
        const i = g.index ? g.index.getX(k) : k;
        let o = used.get(i);
        if (o === undefined) {
          o = positions.length / 3;
          used.set(i, o);
          p.fromBufferAttribute(position, i).applyMatrix4(m.matrixWorld);
          positions.push(p.x, p.y, p.z);
          if (normal) p.fromBufferAttribute(normal, i);
          else p.fromArray(faceNormals!, i * 3);
          p.applyMatrix3(normalMatrix).normalize();
          normals.push(p.x, p.y, p.z);
          uvs.push(uv?.getX(i) ?? 0, uv?.getY(i) ?? 0);
          const c = rgb
            ? [rgb.getX(i) * 255, rgb.getY(i) * 255, rgb.getZ(i) * 255]
            : image
              ? image(uv.getX(i), uv.getY(i))
              : color
                ? new Color(color.getX(i), color.getY(i), color.getZ(i)).convertLinearToSRGB().toArray().map((v) => v * 255)
                : null;
          coloured ||= !!c;
          colors.push(...(c ?? material.color?.clone().convertLinearToSRGB().toArray().map((v) => v * 255) ?? [200, 200, 200]));
        }
        indices.push(o);
      }
      if (flipped) for (let k = start; k < indices.length; k += 3) [indices[k + 1], indices[k + 2]] = [indices[k + 2], indices[k + 1]];
      groups.push({ page, start, count: indices.length - start });
    }
  });
  if (!indices.length) throw new Error('This file contains no surfaces.');
  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    indices: Uint32Array.from(indices),
    colors: coloured ? Uint8Array.from(colors, (v) => Math.max(0, Math.min(255, Math.round(v)))) : undefined,
    uvs: sheets.length ? Float32Array.from(uvs) : undefined,
    groups,
    pages: await Promise.all(sheets.map(toBlob)),
  };
}

/** Colour lookup in a downsized copy of a texture. */
function readPixels(map: Texture): ((u: number, v: number) => number[]) | null {
  const image = map.image as { width: number; height: number } | null;
  if (!image || typeof document === 'undefined') return null;
  const k = Math.min(1, 1024 / Math.max(image.width, image.height));
  const [w, h] = [Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k))];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(map.image as CanvasImageSource, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const wrap = (v: number) => v - Math.floor(v);
  return (u, v) => {
    const y = wrap(map.flipY ? 1 - v : v);
    const q = (Math.min(h - 1, Math.floor(y * h)) * w + Math.min(w - 1, Math.floor(wrap(u) * w))) * 4;
    return [data[q], data[q + 1], data[q + 2]];
  };
}

async function toBlob(map: Texture): Promise<Blob> {
  const image = map.image as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d')!.drawImage(image, 0, 0);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.9));
  if (!blob) throw new Error('A texture in this file could not be read.');
  return blob;
}
