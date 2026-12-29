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
declare module 'three-gpu-pathtracer/src/webgpu/nodes/structs.wgsl.js' {
  export const environmentSampleStruct: unknown;
}
