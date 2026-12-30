import { useProjectStore, type ProjectDoc } from './projectStore';

/**
 * One undo step for work that comes in several pieces, with pauses in between: everything Claude changes for one request.
 * What the person edits themselves in a pause stays a step of its own.
 */
export interface HistoryStep {
  /** The document this step goes back to, once it has changed anything. */
  start?: ProjectDoc;
}

export async function inStep<T>(step: HistoryStep, work: () => T | Promise<T>): Promise<T> {
  const { past: before, doc, meta } = useProjectStore.getState();
  try {
    return await work();
  } finally {
    const after = useProjectStore.getState();
    after.endHistoryGroup();
    const sameProject = after.meta.id === meta.id;
    // a new project starts with an empty history; nothing recorded: nothing to join
    if (sameProject && after.past.at(-1) !== before.at(-1)) {
      const goesOn = step.start !== undefined && before.at(-1) === step.start;
      const past = goesOn ? before : [...before, doc];
      step.start = past.at(-1);
      useProjectStore.setState({ past });
    }
  }
}
