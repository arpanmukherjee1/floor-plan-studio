import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { useProjectStore } from '../state/projectStore';
import { buildExportScene } from './buildExportScene';
import { downloadBlob, slug } from './fileio';

/** Export the whole building to a binary glTF (.glb). */
export async function exportProjectGlb(): Promise<void> {
  const project = useProjectStore.getState().toProject();
  const scene = await buildExportScene(project);
  const glb = await new Promise<ArrayBuffer>((resolve, reject) => {
    new GLTFExporter().parse(scene, (r) => resolve(r as ArrayBuffer), reject, { binary: true });
  });
  downloadBlob(`${slug(project.name)}.glb`, new Blob([glb], { type: 'model/gltf-binary' }));
}
