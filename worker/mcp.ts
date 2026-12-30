import { GUIDANCE } from '../src/assistant/guidance';
import type { ToolInfo } from '../src/connector/protocol';

/** Model Context Protocol over single JSON answers: no sessions, no streams. */

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

export interface RpcMessage {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}
export type CallResult = { ok: boolean; text: string; image?: { type: string; data: string } };

export interface McpHost {
  tools: () => Promise<ToolInfo[]>;
  call: (name: string, input: unknown) => Promise<CallResult>;
}

/** null = nothing to answer (a notification). */
export async function handleRpc(message: RpcMessage, host: McpHost): Promise<object | null> {
  const { id, method, params = {} } = message;
  if (message.jsonrpc !== '2.0' || typeof method !== 'string') return error(id, -32600, 'Invalid request');
  if (id === undefined || id === null) return null;
  const answer = (result: object) => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize':
      return answer({
        protocolVersion: VERSIONS.includes(String(params.protocolVersion)) ? params.protocolVersion : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'floor-plan-studio', title: 'Floor Plan Studio', version: '1.0.0' },
        instructions: `Works on the project open in the person's browser in Floor Plan Studio, a 3D planner for buildings, interiors and grounds. They see each change at once and can undo it. ${GUIDANCE}`,
      });
    case 'ping':
      return answer({});
    case 'tools/list':
      return answer({
        tools: (await host.tools()).map((t) => ({
          name: t.name,
          title: t.name.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase()),
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { readOnlyHint: t.readOnly, destructiveHint: !t.readOnly, openWorldHint: false },
        })),
      });
    case 'tools/call': {
      const known = (await host.tools()).some((t) => t.name === params.name);
      if (!known) return error(id, -32602, 'Unknown tool');
      const { ok, text, image } = await host.call(String(params.name), params.arguments ?? {});
      return answer({ content: [{ type: 'text', text }, ...(image ? [{ type: 'image', data: image.data, mimeType: image.type }] : [])], isError: !ok });
    }
    default:
      return error(id, -32601, 'Method not found');
  }
}

const error = (id: RpcMessage['id'], code: number, text: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message: text } });
