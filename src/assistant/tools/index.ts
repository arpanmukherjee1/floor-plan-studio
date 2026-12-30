import { animationTools } from '../../animation/assistantTools';
import { servicesTools } from '../../services/assistantTools';
import { structuresTools } from '../../structures/assistantTools';
import { inStep, type HistoryStep } from '../../state/historyStep';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { AssistantTool } from '../types';
import { findCatalog } from './catalog';
import { ToolPicture } from './define';
import { placeItems } from './items';
import { makeMaterial, makeObject } from './objects';
import { editOutdoors } from './outdoors';
import { editRooms, editStoreys, editWalls } from './plan';
import { readProject } from './readProject';
import { newProject, showView } from './view';

/** Everything Claude can do in the app, for the panel and for the connector alike. The order is part of the prompt cache: append. */
export const TOOLS: AssistantTool[] = [
  readProject, findCatalog, newProject, editWalls, editRooms, editStoreys, placeItems, editOutdoors, makeObject, makeMaterial, showView,
  ...structuresTools, ...servicesTools, ...animationTools,
];

const byName = new Map(TOOLS.map((t) => [t.name, t]));

export type ToolOutput = { ok: true; text: string; image?: Blob } | { ok: false; text: string };

const LIMIT = 60_000; // characters; a huge answer costs more than it tells

/** Runs one tool on the open project. Never throws, except when stopped. */
export async function runTool(name: string, input: unknown, step: HistoryStep, signal: AbortSignal): Promise<ToolOutput> {
  const tool = byName.get(name);
  if (!tool) return { ok: false, text: `There is no tool "${name}".` };
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, text: JSON.stringify({ INVALID_JSON: String(input) }) };
  const { doc, bootstrapped } = useProjectStore.getState();
  if (!bootstrapped) return { ok: false, text: 'The app is still opening. Try again in a moment.' };
  const floor = getFloor(doc, useViewStore.getState().activeFloorId) ?? doc.building.floors[0];
  try {
    const run = () => tool.run(input as Record<string, unknown>, { floorId: floor.id, signal });
    const result = await (tool.readOnly ? run() : inStep(step, run));
    if (result instanceof ToolPicture) return { ok: true, text: result.text, image: result.image };
    const text = typeof result === 'string' ? result : JSON.stringify(result ?? 'Done');
    return { ok: true, text: text.length > LIMIT ? `${text.slice(0, LIMIT)}… (cut off, ask for one storey or room)` : text };
  } catch (e) {
    if (signal.aborted) throw e;
    return { ok: false, text: e instanceof Error ? e.message : 'That did not work.' };
  }
}
