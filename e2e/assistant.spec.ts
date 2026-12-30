import { expect, test, type Page } from '@playwright/test';
import { call, getState as state, waitBootstrapped } from './helpers';

const gotoApp = async (page: Page) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'reset');
};

/** The assistant with a stand-in for Claude: each request takes the next prepared answer. */

type Block = { text: string } | { tool: string; input: object } | { note: string };
const sse = (blocks: Block[], stop: string) => {
  const events: object[] = [{ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5000, output_tokens: 1 } } }];
  blocks.forEach((b, index) => {
    const [start, delta] =
      'text' in b ? [{ type: 'text', text: '' }, { type: 'text_delta', text: b.text }]
      : 'note' in b ? [{ type: 'thinking', thinking: '', signature: '' }, { type: 'thinking_delta', thinking: b.note }]
      : [{ type: 'tool_use', id: `t${index}${Math.random()}`, name: b.tool, input: {} }, { type: 'input_json_delta', partial_json: JSON.stringify(b.input) }];
    events.push({ type: 'content_block_start', index, content_block: start }, { type: 'content_block_delta', index, delta }, { type: 'content_block_stop', index });
  });
  events.push({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 400 } }, { type: 'message_stop' });
  return events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
};

async function fakeClaude(page: Page, answers: Block[][]) {
  const requests: { messages: { role: string; content: { type: string; text?: string }[] }[]; model: string }[] = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    requests.push(route.request().postDataJSON());
    const blocks = answers.shift();
    if (!blocks) return route.fulfill({ status: 401, headers: cors, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } });
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse(blocks, blocks.some((b) => 'tool' in b) ? 'tool_use' : 'end_turn') });
  });
  return requests;
}

async function connect(page: Page) {
  await page.getByTestId('assistant-toggle').click();
  await expect(page.getByTestId('key-input')).toBeVisible(); // chatting here comes first
  await page.getByTestId('key-input').fill('sk-ant-test-000000000000000000000000');
  await page.getByTestId('key-save').click();
}

const ROOM = { tool: 'edit_walls', input: { rooms: [{ name: 'Studio', corners: [[0, 0], [6, 0], [6, 4], [0, 4]] }], openings: [{ kind: 'door', at: [1, 4] }, { kind: 'window', at: [3, 0], width: 2 }] } };

test('builds a room from a sentence, says what it did, and undoes it as one step', async ({ page }) => {
  await gotoApp(page);
  const requests = await fakeClaude(page, [
    [{ note: 'I will draw the walls first.' }, ROOM],
    [{ tool: 'place_items', input: { add: [{ item: 'bed.double', at: [3, 1.2] }] } }, { tool: 'show_view', input: { view: 'plan' } }],
    [{ text: 'A studio of 24 m² with a double bed is ready.' }],
  ]);
  await connect(page);
  await page.getByTestId('assistant-input').fill('Make a studio');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('assistant-reply').last()).toContainText('is ready');
  await expect(page.getByTestId('assistant-reply').first()).toContainText('walls first');
  expect(await state(page)).toMatchObject({ walls: 4, rooms: 1, openings: 2, items: 1 });

  expect(requests).toHaveLength(3);
  expect(requests[0].model).toBe('claude-opus-5-6');
  expect(requests[0].messages[0].content.at(-1)!.text).toContain('(empty)');
  // the picture of the plan went back with the tool result
  expect(JSON.stringify(requests[2].messages.at(-1))).toContain('"media_type":"image/jpeg"');

  await page.getByTestId('assistant-undo').click();
  expect(await state(page)).toMatchObject({ walls: 0, items: 0 });
});

test('shows Claude the 3D view', async ({ page }) => {
  await gotoApp(page);
  const requests = await fakeClaude(page, [[ROOM], [{ tool: 'show_view', input: { view: 'walk', from: [1, 1, 1.6], to: [5, 3, 1.2] } }], [{ text: 'Looks right.' }]]);
  await connect(page);
  await page.getByTestId('assistant-input').fill('Make a studio and look at it');
  await page.getByTestId('assistant-send').click();
  await expect(page.getByTestId('assistant-reply').last()).toContainText('Looks right', { timeout: 40_000 });
  const result = requests[2].messages.at(-1) as unknown as { content: { content: { type: string; source?: { data: string } }[] }[] };
  const picture = result.content[0].content.find((c) => c.type === 'image');
  expect(picture!.source!.data.length).toBeGreaterThan(8000); // not a black frame
  expect(await call(page, 'cameraView')).toBeTruthy();
});

test('sends what was said, and an attached drawing', async ({ page }) => {
  await page.addInitScript(() => {
    class Speech {
      onresult: ((e: object) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => this.onresult?.({ results: [[{ transcript: 'copy this' }], [{ transcript: 'drawing' }]] }), 50);
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.assign(window, { webkitSpeechRecognition: Speech, SpeechRecognition: Speech });
  });
  await gotoApp(page);
  const requests = await fakeClaude(page, [[{ text: 'Which side is north?' }]]);
  await connect(page);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.getByTestId('assistant-file').setInputFiles({ name: 'sketch.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText('sketch.png')).toBeVisible();
  await page.getByTestId('assistant-mic').click();
  await expect(page.getByTestId('assistant-you')).toContainText('copy this drawing');
  await expect(page.getByTestId('assistant-reply')).toContainText('north');
  expect(requests[0].messages[0].content.map((c) => c.type)).toEqual(['image', 'text']);
});

test('explains a refused key and lets it be replaced', async ({ page }) => {
  await gotoApp(page);
  await fakeClaude(page, []);
  await connect(page);
  await page.getByTestId('assistant-input').fill('Hello');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('assistant-error')).toContainText('did not accept this API key');
  await page.getByRole('button', { name: 'Enter another key' }).click();
  await expect(page.getByTestId('assistant-connect')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }).includes('sk-ant'))).toBe(false);
});
