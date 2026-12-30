import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { analyse, looksEmpty } from './analyse';
import type { ReadablePdf } from './files';
import { readPage, type PdfPage } from './pdf/pageLines';
import { readPdfPage } from './readSheet';
import { onTable, photograph, rasterPlan } from './testing/damage';
import { compare, measure } from './testing/measure';
import { pdfPlan } from './testing/testPdf';
import { APARTMENT, FLAT, L_HOUSE, type DrawStyle, type TestPlan } from './testing/testPlans';
import type { Raster } from './types';

/**
 * Accuracy on drawings with known measurements, through the real reading code. Limits are in cm and sit a little above what
 * is reached today; tighten them when the detection improves.
 */

const PLANS = [FLAT, L_HOUSE, APARTMENT];
const perfect = (plan: TestPlan) => ({ rooms: plan.rooms.length, walls: plan.walls.length, missed: [], wrongKind: [], extra: 0, wrongSwing: [] });

const pdfFile = async (bytes: Uint8Array): Promise<ReadablePdf> => {
  const doc = await getDocument({ data: bytes, verbosity: 0 }).promise;
  return {
    pages: doc.numPages,
    thumbnail: async () => '',
    content: async (n) => readPage((await doc.getPage(n)) as unknown as PdfPage, OPS as unknown as Record<string, number>),
    picture: async (n, scale): Promise<Raster> => {
      const { width, height } = (await doc.getPage(n)).getViewport({ scale });
      const size = { width: Math.round(width), height: Math.round(height) };
      return { ...size, data: new Uint8Array(size.width * size.height).fill(255) };
    },
    close: () => undefined,
  };
};
const tools = { analyse: async (input: Parameters<typeof analyse>[0]) => analyse(input), toBlob: async () => new Blob() };

describe.each<[DrawStyle, number, string]>([
  ['solid', 100, 'a3'],
  ['hollow', 100, 'a3'],
  ['hatched', 100, 'a2'],
  ['hollow', 50, 'a2'],
])('vector PDF, %s walls at 1:%i on %s', (style, ratio, format) => {
  const bytes = pdfPlan(PLANS, style, { ratio, format });
  it.each(PLANS.map((p, i) => [p.name, p, i + 1] as const))('%s', { timeout: 60_000 }, async (_, plan, page) => {
    const sheet = await readPdfPage(await pdfFile(bytes.slice()), page, 0, tools);
    expect(sheet.scale).toMatchObject({ trusted: true, source: 'dimensions' });
    const r = compare(plan, sheet.draft);
    expect(r).toMatchObject(perfect(plan));
    expect(r.cornerMax).toBeLessThan(2);
    expect(r.thicknessMax).toBeLessThan(3.5);
    expect(r.openingShiftMax).toBeLessThan(3);
    expect(r.openingWidthMax).toBeLessThan(style === 'hatched' ? 13 : 3.5);
    expect(sheet.names.map((n) => n.name).sort()).toEqual(plan.rooms.map((n) => n.name).sort());
  });
});

describe.each<DrawStyle>(['solid', 'hollow', 'grey'])('clean picture, %s walls', (style) => {
  it.each(PLANS.map((p) => [p.name, p] as const))('%s', { timeout: 60_000 }, (_, plan) => {
    for (const k of [45, 90]) {
      const { plan: found, guess } = analyse({ picture: rasterPlan(plan, style, k, k > 50 ? 2 : 1.3) });
      const r = measure(plan, found, 1 / k);
      expect(r).toMatchObject(perfect(plan));
      expect(r.cornerMax).toBeLessThan(2.5);
      expect(r.openingShiftMax).toBeLessThan(4);
      expect(Math.abs(guess.metre / k - 1)).toBeLessThan(0.08); // from door widths alone
    }
  });
});

describe('poor photo: turned, shaded, grainy, blurred', () => {
  it.each(([[FLAT, 'solid', 3], [L_HOUSE, 'solid', -7], [APARTMENT, 'solid', 3], [FLAT, 'hollow', -7], [L_HOUSE, 'hollow', 3], [APARTMENT, 'hollow', 3]] as const).map(([p, s, d]) => [p.name, s, d, p] as const))(
    '%s, %s walls, %i degrees',
    { timeout: 60_000 },
    (_, style, degrees, plan) => {
      const r = analyse({ picture: photograph(rasterPlan(plan, style, 90, 2.5), { degrees }) });
      expect(Math.abs((r.plan.angle * 180) / Math.PI + degrees)).toBeLessThan(0.1);
      const report = measure(plan, r.plan, 1 / 90);
      expect(report).toMatchObject(perfect(plan));
      expect(report.cornerMax).toBeLessThan(3);
    },
  );

  it.each(([[FLAT, 'solid'], [L_HOUSE, 'hollow'], [APARTMENT, 'solid']] as const).map(([p, s]) => [p.name, s, p] as const))('%s on a table, seen at an angle, %s walls', { timeout: 60_000 }, (_, style, plan) => {
    const flat = rasterPlan(plan, style, 90, 2.5);
    const a = flat.height / flat.width;
    const photo = photograph(onTable(flat, 1700, 1400, [180, 150, 1520, 100, 1600, 100 + 1420 * a, 90, 170 + 1425 * a]), { degrees: 0 });
    const r = analyse({ picture: photo });
    const report = measure(plan, r.plan, flat.width / 90 / r.picture.width);
    expect(report).toMatchObject(perfect(plan));
    expect(report.cornerMax).toBeLessThan(10); // the corners of the sheet are found to a few millimetres of paper
  });
});

it('reads a page lying on its side', () => {
  const { plan } = analyse({ picture: rasterPlan(FLAT, 'solid', 60), quarters: 1 });
  const again = analyse({ picture: analyse({ picture: rasterPlan(FLAT, 'solid', 60), quarters: 1 }).picture, quarters: 3 });
  expect(plan.height).toBeGreaterThan(plan.width);
  expect(measure(FLAT, again.plan, 1 / 60)).toMatchObject(perfect(FLAT));
});
