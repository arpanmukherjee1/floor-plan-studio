import { sync } from './materialFactory';
import { onTextureLoaded } from './textureLibrary';

onTextureLoaded(sync);

export { getMaterial } from './materialFactory';
export { decalMaterial } from './decal';
export { SurfaceMaterial } from './SurfaceMaterial';
export { metricBoxUV } from './uv';
export { assetUrl, onTextureLoaded, texturesReady, track } from './textureLibrary';
