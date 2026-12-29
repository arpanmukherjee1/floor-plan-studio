import type { RoomScan, ScanMarker } from '../types';

/**
 * Saves a scan as one GLB: any 3D viewer can open it, and the structured data (markers, path, sight lines)
 * travels in `asset.extras.fpScan`. Hand-written because the phone should not need three.js to save.
 */

export const SCAN_FORMAT_VERSION = 1;

/** Contents of `asset.extras.fpScan`. */
export interface ScanExtras {
  version: number;
  name: string;
  source: RoomScan['source'];
  capturedAt: string;
  markers: ScanMarker[];
  path: [number, number][];
  north?: [number, number];
  /** Accessor holding RoomScan.sightLines as VEC3. */
  sightLines?: number;
}

const FLOAT = 5126;
const UINT = 5125;
const USHORT = 5123;
const UBYTE = 5121;

export async function writeScanFile(scan: RoomScan): Promise<Blob> {
  const { mesh, markers } = scan;
  const parts: Uint8Array[] = [];
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  let length = 0;

  const addView = (data: ArrayBufferView): number => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const padding = -bytes.length & 3;
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length });
    parts.push(bytes, new Uint8Array(padding));
    length += bytes.length + padding;
    return bufferViews.length - 1;
  };
  const addAccessor = (data: ArrayBufferView & { length: number }, componentType: number, type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4', extra = {}) => {
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type];
    accessors.push({ bufferView: addView(data), componentType, type, count: data.length / size, ...extra });
    return accessors.length - 1;
  };

  const attributes: Record<string, number> = {
    POSITION: addAccessor(mesh.positions, FLOAT, 'VEC3', bounds(mesh.positions)),
    NORMAL: addAccessor(mesh.normals, FLOAT, 'VEC3'),
  };
  if (mesh.colors) attributes._RGB = addAccessor(withAlpha(mesh.colors), UBYTE, 'VEC4', { normalized: true });
  const texcoord = mesh.uvs && addAccessor(mesh.uvs, FLOAT, 'VEC2');
  const linear = mesh.colors && mesh.groups.some((g) => g.page < 0) ? addAccessor(linearColours(mesh.colors), USHORT, 'VEC4', { normalized: true }) : undefined;

  const images: object[] = [];
  for (const page of mesh.pages) images.push({ bufferView: addView(new Uint8Array(await page.arrayBuffer())), mimeType: page.type || 'image/jpeg' });
  // photos already contain the room's light, so they are shown unlit
  const unlit = { KHR_materials_unlit: {} };
  const materials = [
    ...mesh.pages.map((_, i) => ({ name: `Photo ${i + 1}`, pbrMetallicRoughness: { baseColorTexture: { index: i }, metallicFactor: 0 }, extensions: unlit })),
    { name: 'Plain', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.9 }, ...(mesh.colors ? { extensions: unlit } : {}) },
  ];
  const primitives = mesh.groups.map((g) => ({
    attributes: {
      ...attributes,
      ...(g.page >= 0 && texcoord !== undefined ? { TEXCOORD_0: texcoord } : {}),
      ...(g.page < 0 && linear !== undefined ? { COLOR_0: linear } : {}),
    },
    indices: addAccessor(mesh.indices.slice(g.start, g.start + g.count), UINT, 'SCALAR'),
    material: g.page < 0 ? mesh.pages.length : g.page,
  }));

  const extras: ScanExtras = {
    version: SCAN_FORMAT_VERSION,
    name: scan.name,
    source: scan.source,
    capturedAt: scan.capturedAt,
    markers,
    path: scan.path,
    north: scan.north,
    sightLines: scan.sightLines?.length ? addAccessor(scan.sightLines, FLOAT, 'VEC3') : undefined,
  };
  const json = {
    asset: { version: '2.0', generator: 'Floor Plan Studio', extras: { fpScan: extras } },
    extensionsUsed: ['KHR_materials_unlit'],
    scene: 0,
    scenes: [{ nodes: [0, ...markers.map((_, i) => i + 1)] }],
    nodes: [{ name: 'Scan', mesh: 0 }, ...markers.map((m) => ({ name: m.label, translation: m.position }))],
    meshes: [{ primitives }],
    materials,
    ...(images.length ? { images, textures: images.map((_, source) => ({ source })) } : {}),
    accessors,
    bufferViews,
    buffers: [{ byteLength: length }],
  };
  return packGlb(json, parts, length);
}

function packGlb(json: object, parts: Uint8Array[], binaryLength: number): Blob {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padding = -text.length & 3;
  const textLength = text.length + padding;
  const header = new Uint32Array([0x46546c67, 2, 28 + textLength + binaryLength, textLength, 0x4e4f534a]);
  const spaces = new Uint8Array(padding).fill(0x20);
  return new Blob([header, text, spaces, new Uint32Array([binaryLength, 0x004e4942]), ...(parts as Uint8Array<ArrayBuffer>[])], {
    type: 'model/gltf-binary',
  });
}

function bounds(p: Float32Array): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    min[i % 3] = Math.min(min[i % 3], p[i]);
    max[i % 3] = Math.max(max[i % 3], p[i]);
  }
  return { min, max };
}

function withAlpha(rgb: Uint8Array): Uint8Array {
  const out = new Uint8Array((rgb.length / 3) * 4).fill(255);
  for (let i = 0; i < rgb.length / 3; i++) out.set(rgb.subarray(i * 3, i * 3 + 3), i * 4);
  return out;
}

/** glTF vertex colours are linear; 16 bits keep dark tones smooth. */
function linearColours(rgb: Uint8Array): Uint16Array {
  const table = Uint16Array.from({ length: 256 }, (_, v) => {
    const s = v / 255;
    return Math.round((s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * 65535);
  });
  const out = new Uint16Array((rgb.length / 3) * 4).fill(65535);
  for (let i = 0; i < rgb.length / 3; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] = table[rgb[i * 3 + c]];
  return out;
}
