import type { Tool } from '../state/selectionStore';

const touchScreen = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

/** Can a thing on the plan be dragged now? On touch screens only once it is selected, so a finger can move the plan. */
export const canDrag = (tool: Tool, selected: boolean): boolean => tool === 'select' && (selected || !touchScreen);
