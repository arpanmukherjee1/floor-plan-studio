import type { Id } from '../types/model';

/**
 * A thing Claude can do in the app. The same list serves the assistant panel (API key) and the connector (Claude's own
 * apps), so a tool must stand on its own: validate the input, return small plain data, throw an Error with a sentence that
 * says what to do instead. Lengths in metres, plan coordinates (x, y), angles in degrees.
 */
export interface AssistantTool {
  name: string;
  /** What it does, what it returns, when to use it. At most 1 KB. */
  description: string;
  /** JSON Schema of one object. At most 4 KB. */
  inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
  /** Changes nothing in the project. */
  readOnly?: boolean;
  /** Runs inside a history group: everything one request does is one undo step. */
  run: (input: Record<string, unknown>, context: ToolContext) => unknown;
}

export interface ToolContext {
  /** Storey being edited. */
  floorId: Id;
  signal: AbortSignal;
}

export type AssistantErrorCode =
  | 'notConnected' | 'badKey' | 'noCredit' | 'rateLimited' | 'refused' | 'offline' | 'cancelled' | 'tooLong' | 'failed';

/** `message` is written for the user. */
export class AssistantError extends Error {
  code: AssistantErrorCode;
  constructor(code: AssistantErrorCode, message: string) {
    super(message);
    this.name = 'AssistantError';
    this.code = code;
  }
}
