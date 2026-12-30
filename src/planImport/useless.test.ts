import { expect, it } from 'vitest';
import { analyse, looksEmpty } from './analyse';

it('says when there is no plan', () => {
  const noise = { width: 900, height: 700, data: Uint8Array.from({ length: 630_000 }, (_, i) => (i * 7919 + ((i * i) % 911) * 31) % 256) };
  const blank = { width: 900, height: 700, data: new Uint8Array(630_000).fill(240) };
  for (const picture of [noise, blank]) expect(looksEmpty(analyse({ picture }).plan)).toBe(true);
});
