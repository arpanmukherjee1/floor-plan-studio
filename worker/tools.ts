import type { ToolInfo } from '../src/connector/protocol';

const MOST_TOOLS = 60;
const MOST_TEXT = 200_000; // characters; the app's own list has about a third of that

/** The list comes from a browser and is kept for it, so it may be neither large nor anything else than a list of tools. */
export function goodTools(tools: unknown): tools is ToolInfo[] {
  return (
    Array.isArray(tools) &&
    tools.length <= MOST_TOOLS &&
    tools.every((t: Partial<ToolInfo> | null) => typeof t?.name === 'string' && typeof t.description === 'string' && typeof t.inputSchema === 'object' && t.inputSchema !== null) &&
    JSON.stringify(tools).length <= MOST_TEXT
  );
}
