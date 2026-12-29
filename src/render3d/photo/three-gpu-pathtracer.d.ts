/** Deep imports of three-gpu-pathtracer that ship without types. */
declare module 'three-gpu-pathtracer/src/objects/PhysicalCamera.js' {
  import { PerspectiveCamera } from 'three';
  export class PhysicalCamera extends PerspectiveCamera {
    fStop: number;
    bokehSize: number;
    focusDistance: number;
    apertureBlades: number;
  }
}
declare module 'three-gpu-pathtracer/src/webgpu/compute/targets.js' {
  import type { StorageTexture } from 'three/webgpu';
  export function createAuxImageTarget(name?: string): StorageTexture;
}
declare module 'three-gpu-pathtracer/src/webgpu/compute/UnpackAuxKernel.js' {
  import type { ComputeNode, StorageArrayTexture, StorageTexture } from 'three/webgpu';
  export class UnpackAuxKernel {
    kernel: ComputeNode;
    auxTarget: StorageArrayTexture;
    albedoTarget: StorageTexture;
    normalTarget: StorageTexture;
    setWorkgroupSize(x: number, y: number, z: number): this;
    getDispatchSize(width: number, height: number): number[];
    dispose(): void;
  }
}
