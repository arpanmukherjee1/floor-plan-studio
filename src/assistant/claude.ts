import Anthropic from '@anthropic-ai/sdk';
import { useConnection } from './connection';
import { AssistantError } from './types';

/** Every request to Claude goes through this file. Reached through import(), so the SDK stays out of the first bundle. */

export type Effort = 'low' | 'medium' | 'high';

export function client(): Anthropic {
  const { key } = useConnection.getState();
  if (!key) throw new AssistantError('notConnected', 'Connect Claude first.');
  // The key is the user's own, typed in by them and kept in their browser: nobody else's key is ever shipped.
  return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
}

/** Options every request shares. `fallbacks` lets another Claude model answer when a safety check stops the first one; Haiku has none. */
export function common(effort: Effort) {
  const { model } = useConnection.getState();
  return {
    model,
    ...(model !== 'claude-haiku-5-5' && { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const }),
    output_config: { effort },
  };
}

export function toAssistantError(e: unknown): AssistantError {
  if (e instanceof AssistantError) return e;
  if (e instanceof Anthropic.APIUserAbortError) return new AssistantError('cancelled', 'Stopped.');
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return new AssistantError('badKey', 'Claude did not accept this API key. Check it, or create a new one.');
  if (e instanceof Anthropic.RateLimitError) return new AssistantError('rateLimited', 'Too many requests right now. Wait a minute, then try again.');
  if (e instanceof Anthropic.APIConnectionError) return new AssistantError('offline', 'Claude could not be reached. Check your internet connection.');
  if (e instanceof Anthropic.APIError) {
    if (e.status === 402 || /credit balance/i.test(e.message))
      return new AssistantError('noCredit', 'This Claude account has no API credit left. Claim or add credit in the Claude Console.');
    if (e.status === 413) return new AssistantError('tooLong', 'That is too much to send at once. Try a smaller file.');
    if (e.status && e.status >= 500) return new AssistantError('failed', 'Claude is busy at the moment. Try again shortly.');
  }
  return new AssistantError('failed', 'Claude could not finish this. Try again.');
}

export async function toImageBlock(image: Blob): Promise<Anthropic.Beta.BetaImageBlockParam> {
  const bytes = new Uint8Array(await image.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { type: 'image', source: { type: 'base64', media_type: image.type as 'image/png', data: btoa(binary) } };
}

export interface AskOptions {
  /** PNG, JPEG or WebP. Scale them to at most ~2000 px a side first. */
  images?: Blob[];
  signal?: AbortSignal;
  effort?: Effort;
}

/** One question, one answer as data. `schema` is a JSON Schema whose objects all have `additionalProperties: false` and `required`. */
export async function askClaudeJson<T>(prompt: string, schema: Record<string, unknown>, { images = [], signal, effort = 'medium' }: AskOptions = {}): Promise<T> {
  try {
    const { output_config, ...rest } = common(effort);
    const stream = client().beta.messages.stream(
      {
        ...rest,
        max_tokens: 64000,
        output_config: { ...output_config, format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: [...(await Promise.all(images.map(toImageBlock))), { type: 'text', text: prompt }] }],
      },
      { signal },
    );
    const message = await stream.finalMessage();
    if (message.stop_reason === 'refusal') throw new AssistantError('refused', 'Claude declined this request. Try asking differently.');
    if (message.stop_reason === 'max_tokens') throw new AssistantError('tooLong', 'The answer was too long. Ask for less at a time.');
    if (message.stop_reason !== 'end_turn') throw new AssistantError('failed', 'Claude could not finish this. Try again.');
    return JSON.parse(message.content.map((b) => (b.type === 'text' ? b.text : '')).join('')) as T;
  } catch (e) {
    throw toAssistantError(e);
  }
}
