import { z } from 'zod';
import type { AssistantTool, ToolContext } from '../types';

/** A tool whose input is described once, as a zod schema: Claude sees it as JSON Schema, and nothing runs unchecked. */
export function defineTool<S extends z.ZodObject>(tool: {
  name: string;
  description: string;
  input: S;
  readOnly?: boolean;
  run: (input: z.infer<S>, context: ToolContext) => unknown;
}): AssistantTool {
  const { $schema: _dialect, ...schema } = z.toJSONSchema(tool.input, { io: 'input' }) as Record<string, unknown>;
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: schema as AssistantTool['inputSchema'],
    readOnly: tool.readOnly,
    run: (raw, context) => {
      const parsed = tool.input.safeParse(raw);
      if (!parsed.success)
        throw new Error(`Input not understood. ${parsed.error.issues.slice(0, 6).map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`);
      return tool.run(parsed.data, context);
    },
  };
}

/** A picture as a tool result. */
export class ToolPicture {
  constructor(
    readonly image: Blob,
    readonly text: string,
  ) {}
}

export const metres = z.number().min(-2000).max(2000);
export const point = z.tuple([metres, metres]).describe('[x, y] in metres');
export const HEX = /^#[0-9a-f]{6}$/i;
