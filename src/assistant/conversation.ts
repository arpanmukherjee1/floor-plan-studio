import type Anthropic from '@anthropic-ai/sdk';
import type { HistoryStep } from '../state/historyStep';
import { useProjectStore } from '../state/projectStore';
import { client, common, toAssistantError, toImageBlock } from './claude';
import { useConnection } from './connection';
import { situation, SYSTEM } from './prompt';
import { useAssistant, type Attachment } from './assistantStore';
import { runTool, TOOLS } from './tools';
import { AssistantError } from './types';

/** The conversation with Claude and the loop that runs its tools. Reached through import() from the panel. */

type Message = Anthropic.Beta.BetaMessageParam;

/** Only ever added to: Claude's thinking is tied to everything before it. A request that fails is taken off the end again. */
let history: Message[] = [];
let note: string | undefined;
let running: AbortController | null = null;

const MAX_ROUNDS = 60;
const TOOL_PARAMS = TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema, eager_input_streaming: true }));

/** US dollars per million tokens: input, output, read from cache. Written to cache costs 1.25 x input. */
const PRICES: Record<string, [number, number, number]> = {
  'claude-opus-5-6': [4, 20, 0.2],
  'claude-sonnet-5-6': [2, 10, 0.1],
  'claude-haiku-5-5': [0.1, 0.5, 0.01],
};

export function stop(): void {
  running?.abort();
}

export function newConversation(): void {
  stop();
  history = [];
  note = undefined;
  useAssistant.getState().clear();
}

export async function send(text: string, attachments: Attachment[] = []): Promise<void> {
  if (running) return;
  const ui = useAssistant.getState();
  const abort = (running = new AbortController());
  const { signal } = abort;
  const step: HistoryStep = {};
  const before = history.length;
  ui.begin(text, attachments.map((a) => a.name));
  try {
    const files = await Promise.all(attachments.map(toBlock));
    history.push({ role: 'user', content: [...files, { type: 'text', text: `${situation(note)}\n\n${text}` }] });
    note = undefined;
    for (let round = 0; ; round++) {
      const message = await answer(signal);
      history.push({ role: 'assistant', content: message.content });
      if (message.stop_reason === 'pause_turn') continue;
      if (message.stop_reason !== 'tool_use') {
        check(message.stop_reason);
        break;
      }
      if (round >= MAX_ROUNDS) throw new AssistantError('failed', 'This took too many steps, so it stopped here. Say "go on" to continue.');
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of message.content) {
        if (call.type !== 'tool_use') continue;
        useAssistant.getState().doing(call.name);
        const out = await runTool(call.name, call.input, step, signal);
        results.push({
          type: 'tool_result',
          tool_use_id: call.id,
          is_error: !out.ok,
          content: [{ type: 'text', text: out.text }, ...(out.ok && out.image ? [await toImageBlock(out.image)] : [])],
        });
      }
      history.push({ role: 'user', content: results });
    }
    useAssistant.getState().finish(step.start !== undefined);
  } catch (e) {
    // A half-finished exchange can't be continued. What was built stays; Claude is told so next time.
    history.length = before;
    if (step.start) note = 'The previous request ended part-way. The project may hold some of its changes; read it before going on.';
    useAssistant.getState().fail(toAssistantError(e), step.start !== undefined);
  } finally {
    running = null;
  }
}

async function answer(signal: AbortSignal): Promise<Anthropic.Beta.BetaMessage> {
  const { model } = useConnection.getState();
  const { betas = [], ...options } = common('medium');
  const updates = model !== 'claude-haiku-5-5';
  const stream = client().beta.messages.stream(
    {
      ...options,
      max_tokens: 64_000,
      betas: updates ? [...betas, 'thinking-display-updates-2026-08-18'] : betas,
      ...(updates && { thinking: { type: 'adaptive', display: 'updates' } }),
      cache_control: { type: 'ephemeral' },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      tools: TOOL_PARAMS,
      messages: history,
    },
    { signal },
  );
  const ui = useAssistant.getState();
  let part: 'text' | 'thinking' | null = null;
  for await (const event of stream) {
    if (event.type === 'content_block_start') {
      part = null;
      if (event.content_block.type === 'tool_use') ui.doing(event.content_block.name);
    } else if (event.type === 'content_block_delta') {
      // with display "updates", thinking that has text is a note for the person
      const [kind, words] = event.delta.type === 'text_delta' ? (['text', event.delta.text] as const) : event.delta.type === 'thinking_delta' ? (['thinking', event.delta.thinking] as const) : [null, ''];
      if (!kind || !words) continue;
      ui.say(words, part !== kind, kind === 'thinking');
      part = kind;
    }
  }
  const message = await stream.finalMessage();
  const { usage } = message;
  const [input, output, cached] = PRICES[model];
  ui.spend((usage.input_tokens * input + (usage.cache_creation_input_tokens ?? 0) * input * 1.25 + (usage.cache_read_input_tokens ?? 0) * cached + usage.output_tokens * output) / 1e6);
  return message;
}

function check(reason: string | null): void {
  if (reason === 'end_turn' || reason === 'stop_sequence') return;
  if (reason === 'refusal') throw new AssistantError('refused', 'Claude declined this request. Try asking differently.');
  if (reason === 'max_tokens' || reason === 'model_context_window_exceeded') throw new AssistantError('tooLong', 'This became too long. Ask for a smaller step, or start a new conversation.');
  throw new AssistantError('failed', 'Claude could not finish this. Try again.');
}

async function toBlock({ blob }: Attachment): Promise<Anthropic.Beta.BetaContentBlockParam> {
  if (blob.type !== 'application/pdf') return toImageBlock(blob);
  const image = await toImageBlock(blob);
  return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: (image.source as { data: string }).data } };
}

// another project: earlier talk about ids and rooms would only mislead
useProjectStore.subscribe((s, old) => {
  if (s.meta.id !== old.meta.id && !running && history.length) note = 'Another project is open now. Ids and rooms from before no longer apply.';
});
