import { useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import { GUIDANCE } from './guidance';
import { selection } from './tools/readProject';

/** What Claude knows before the first message. Fixed text: it is cached, so nothing that changes belongs here. */
export const SYSTEM = `You are the design assistant inside Floor Plan Studio, an app for planning buildings, interiors and grounds of any size: a room, a house, a warehouse, a sports ground. You work directly on the project the person has open, with the tools. They see every change at once and can undo a whole request with one click.

${GUIDANCE}

Reply in the person's language, in one to three short plain sentences: what is different now, and anything they should know or decide. No lists of tool calls, no ids, no headings.`;

/** Goes with every message: where the person is. */
export function situation(note?: string): string {
  const { mode, activeFloorId, threeD } = useViewStore.getState();
  const { meta, doc } = useProjectStore.getState();
  const floor = doc.building.floors.find((f) => f.id === activeFloorId) ?? doc.building.floors[0];
  const screen = mode === 'design' ? 'the plan' : mode === 'walkthrough' ? (threeD.cameraMode === 'firstPerson' ? 'walking in 3D' : 'the 3D view') : mode === 'objects' ? 'the Object Studio' : 'the scanner';
  const empty = doc.building.floors.every((f) => !f.walls.length && !f.items.length) && !doc.site.zones.length;
  const selected = selection();
  return `<situation>\nProject: ${JSON.stringify(meta.name)}${empty ? ' (empty)' : ''}. Storey: ${JSON.stringify(floor.name)}. On screen: ${screen}. Selected: ${selected.join(', ') || 'nothing'}.${note ? `\n${note}` : ''}\n</situation>`;
}
