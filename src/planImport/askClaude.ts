import { AssistantError } from '../assistant/types';
import { useImport } from './importStore';
import { ImportError } from './files';
import { mergeReading, READING_PROMPT, readingSchema, type PlanReading } from './improve';
import { decodePicture } from './pixels';
import { runTask } from './runImport';

const LONGEST = 2000;

/** Sends the picture on screen to Claude and merges the answer into the measured plan, as one step that undo takes back. */
export const askClaude = (): Promise<void> =>
  runTask('Claude is reading the plan', async (signal) => {
    const { sheets, current } = useImport.getState();
    const { id, picture } = sheets[current];
    try {
      const canvas = await decodePicture(picture, LONGEST);
      const image = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
      if (!image) throw new ImportError('The picture could not be prepared for Claude.');
      const { askClaudeJson } = await import('../assistant/claude');
      const reading = await askClaudeJson<PlanReading>(READING_PROMPT, readingSchema(), { images: [image], signal });
      signal.throwIfAborted();
      const now = useImport.getState();
      const sheet = now.sheets[now.current];
      if (sheet?.id !== id) return;
      const { edit, note } = mergeReading(sheet, reading);
      now.change(() => ({ ...edit, improved: note }));
    } catch (e) {
      throw e instanceof AssistantError ? new ImportError(e.message) : e;
    }
  });
