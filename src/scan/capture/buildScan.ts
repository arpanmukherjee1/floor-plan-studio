import type { ScanMesh } from '../types';
import type { DepthFusion } from './depthFusion';
import { smoothMesh, vertexNormals } from './meshOps';
import { textureMesh, type Progress } from './photoMapping';
import type { PhotoSet } from './photoSet';
import { flattenPlanes } from './planes';
import { extractSurface } from './surfaceNets';

/** Fused depth and photos -> finished mesh. Null when too little was captured. */
export async function buildScanMesh(fusion: DepthFusion, photos: PhotoSet | null, progress: Progress): Promise<ScanMesh | null> {
  const { voxel } = fusion.settings;
  await progress('Building surfaces');
  const { positions, indices } = extractSurface(fusion);
  if (!indices.length) return null;
  await progress('Straightening walls');
  smoothMesh(positions, indices, voxel > 0.04 ? 6 : 9);
  flattenPlanes(positions, indices, voxel);
  const normals = vertexNormals(positions, indices);
  return textureMesh({ positions, normals, indices }, photos, { data: fusion.points, count: fusion.pointCount }, voxel, progress);
}
