import { z } from 'zod';
import { createEmptyProject } from '../../lib/factory';
import { openProject } from '../../lib/openProject';
import { useViewStore } from '../../state/viewStore';
import { defineTool, metres, ToolPicture } from './define';
import { describeProject } from './readProject';
import { floorBy, project } from './lookup';

const place = z.tuple([metres, metres, metres]).describe('[x, y on the plan, height above this storey]');
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done, stop) => {
    const t = setTimeout(done, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), stop(new DOMException('Stopped', 'AbortError'))), { once: true });
  });

async function until(ready: () => boolean, limit: number, signal: AbortSignal): Promise<boolean> {
  for (const end = performance.now() + limit; performance.now() < end; ) {
    if (ready()) return true;
    await wait(120, signal);
  }
  return ready();
}

export const showView = defineTool({
  name: 'show_view',
  description:
    'Shows the person the plan, the 3D view from outside, or a walk inside, from where you choose, and gives you the picture. Use it to check your own work after a larger change and fix what looks wrong; not after every small step. ' +
    'Without `from` a good overall view is chosen.',
  input: z.object({
    view: z.enum(['plan', '3d', 'walk']),
    from: place.optional().describe('Where the camera stands. Eye height is 1.6'),
    to: place.optional().describe('What it looks at'),
    storey: z.string().optional(),
    roof: z.boolean().optional().describe('With roof and storeys above. Default false inside, so you can look in from above'),
    picture: z.boolean().optional().describe('false: only show it, send no picture'),
  }),
  readOnly: true,
  run: async ({ view, from, to, storey, roof, picture = true }, { floorId, signal }) => {
    const floor = floorBy(storey, floorId);
    const vs = useViewStore.getState();
    if (floor.id !== vs.activeFloorId) vs.setActiveFloor(floor.id);
    const showing = `Showing the ${view === 'plan' ? 'plan' : view === 'walk' ? 'walkthrough' : '3D view'} of ${floor.name}.`;

    if (view === 'plan') {
      vs.setMode('design');
      vs.fitPlan();
      if (!picture) return showing;
      await wait(350, signal);
      const { stages } = (await import('konva')).default;
      const stage = stages.find((s) => s.container().closest('[data-testid="canvas-2d"]')) ?? stages[0];
      if (!stage) return `${showing} No picture could be taken.`;
      return new ToolPicture(await jpeg(stage.toCanvas({ pixelRatio: 1 }), pageColor()), showing);
    }

    const { cameraBridge } = await import('../../render3d/cameras/cameraBridge');
    vs.setMode('walkthrough');
    vs.setRender('live');
    vs.setCameraMode(view === 'walk' ? 'firstPerson' : 'orbit');
    if (roof !== undefined && useViewStore.getState().threeD.showRoof !== roof) vs.toggleRoof();
    if (document.hidden) return `${showing} The app is in a background tab, so there is no picture. Ask the person to bring it to the front if you need one.`;
    if (!(await until(() => !!cameraBridge.set, 20_000, signal))) return `${showing} The 3D view is still loading; try again in a moment.`;
    await wait(200, signal); // the controls of the new mode pick their own start first
    if (from && to) cameraBridge.set?.([from[0], floor.elevation + from[2], from[1]], [to[0], floor.elevation + to[2], to[1]]);
    if (!picture) return showing;
    await wait(300, signal);
    await until(() => cameraBridge.ready, 20_000, signal);
    const shot = await Promise.race([cameraBridge.capture?.(), wait(5000, signal)]);
    return shot ? new ToolPicture(await jpeg(shot), showing) : `${showing} No picture could be taken.`;
  },
});

const pageColor = () => getComputedStyle(document.body).backgroundColor;

/** At most 1280 px a side: plenty to judge a room by, and cheap to send. */
async function jpeg(source: HTMLCanvasElement, background = '#000'): Promise<Blob> {
  const k = Math.min(1, 1280 / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(source.width * k), Math.round(source.height * k)];
  const g = canvas.getContext('2d')!;
  g.fillStyle = background;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made.'))), 'image/jpeg', 0.85));
}

export const newProject = defineTool({
  name: 'new_project',
  description: 'Starts an empty project and opens it. The project that was open stays saved on this device (File menu). Use it when the person wants something new rather than a change to what is open; if the open project is empty, just use that.',
  input: z.object({ name: z.string().min(1).max(80) }),
  run: ({ name }) => {
    const next = createEmptyProject(name);
    next.settings = { ...next.settings, units: project().settings.units, buildingCode: project().settings.buildingCode };
    openProject(next);
    return describeProject(next.building.floors[0]);
  },
});
