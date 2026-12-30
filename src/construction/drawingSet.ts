import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { downloadBlob, slug } from '../export/fileio';
import { useProjectStore } from '../state/projectStore';
import { DrawingSetDialog } from './DrawingSetDialog';
import type { SetOptions } from './options';

/** Exports the whole set of construction drawings as one PDF. Without options it asks for them first. */
export async function exportDrawingSet(options?: SetOptions): Promise<void> {
  const chosen = options ?? (await ask());
  if (!chosen) return;
  const project = useProjectStore.getState().toProject();
  if (!project.building.floors.some((f) => f.walls.length) && !project.site.zones.length) throw new Error('There is nothing to draw yet. Add walls or a garden first.');
  const { buildDrawingSet } = await import('./buildSet');
  const { doc } = buildDrawingSet(project, chosen);
  downloadBlob(`${slug(project.name)}-construction-${slug(chosen.revision || 'p1')}.pdf`, doc.output('blob'));
}

/** Opens the dialog; null when it is closed without exporting. */
function ask(): Promise<SetOptions | null> {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  return new Promise((resolve) => {
    const done = (o: SetOptions | null) => {
      root.unmount();
      host.remove();
      resolve(o);
    };
    root.render(createElement(DrawingSetDialog, { onDone: done }));
  });
}
