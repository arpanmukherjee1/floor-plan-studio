import { newId } from '../lib/id';
import { follow, looksEmpty, type AnalyseInput, type Analysis } from './analyse';
import type { ReadablePdf } from './files';
import { scaleContent, type PageContent } from './pdf/pageLines';
import { readScale } from './pdf/readScale';
import { roomLabels, type RoomLabel } from './pdf/roomLabels';
import type { Sheet } from './sheet';
import { toDraft } from './toDraft';
import type { FoundPlan, PageText, PlanScale, Raster } from './types';

/** One page or picture -> a Sheet ready to be checked. */

type Analyse = (input: AnalyseInput) => Promise<Analysis>;
interface Tools {
  analyse: Analyse;
  toBlob: (r: Raster) => Promise<Blob>;
}

const PIXELS_PER_METRE = 64;
const MOST_PIXELS = 3200;
export const PICTURE_SIDE = 2200;

export async function readPicture(picture: Raster, quarters: number, { analyse, toBlob }: Tools): Promise<Sheet> {
  const result = await analyse({ picture, quarters });
  return sheetFrom(result, guessScale(result), [], { page: null, quarters, title: 'Plan', titled: false }, toBlob);
}

export async function readPdfPage(pdf: ReadablePdf, page: number, quarters: number, tools: Tools): Promise<Sheet> {
  const content = await pdf.content(page);
  const about = { page, quarters, ...pageTitle(content.texts, page) };
  const longest = Math.max(content.width, content.height);
  if (!isScan(content)) {
    const scale = readScale(content.texts, content.prims, { ...content, pixelsPerPoint: 1 });
    // fine enough for thin walls, without a picture of a hundred million pixels
    const wanted = scale ? PIXELS_PER_METRE * scale.metresPerPixel : PICTURE_SIDE / longest;
    const k = Math.min(MOST_PIXELS / longest, Math.max(1400 / longest, wanted));
    const { texts, prims } = scaleContent(content, k);
    const known = scale && { ...scale, metresPerPixel: scale.metresPerPixel / k };
    const picture = await pdf.picture(page, k);
    const size = { width: picture.width, height: picture.height };
    const metre = known?.trusted ? 1 / known.metresPerPixel : undefined;
    const result = await tools.analyse({ picture, prims, quarters, metre });
    if (!looksEmpty(result.plan)) {
      const labels = roomLabels(texts).map((l) => ({ ...l, at: follow(l.at, size, quarters, result.plan.angle) }));
      return sheetFrom(result, known ? checked(known, result) : guessScale(result), labels, about, tools.toBlob);
    }
  }
  const k = PICTURE_SIDE / longest;
  const picture = await pdf.picture(page, k);
  const result = await tools.analyse({ picture, quarters });
  const printed = readScale(content.texts, [], { width: picture.width, height: picture.height, pixelsPerPoint: k });
  return sheetFrom(result, printed ? checked(printed, result) : guessScale(result), [], about, tools.toBlob);
}

/** A scanned page holds one big picture and next to no lines. */
const isScan = (c: PageContent) => c.prims.length < 8 || (c.pictureShare > 0.35 && c.prims.length < 60);

async function sheetFrom(result: Analysis, scale: PlanScale, labels: RoomLabel[], about: Pick<Sheet, 'page' | 'quarters' | 'title' | 'titled'>, toBlob: Tools['toBlob']): Promise<Sheet> {
  const draft = toDraft(result.plan, scale);
  const { offset, scale: k } = draft.placement;
  return {
    ...about,
    id: newId(),
    draft,
    scale,
    names: labels.map((l) => ({ name: l.name, drawn: true, at: { x: l.at.x * k + offset.x, y: l.at.y * k + offset.z } })),
    picture: await toBlob(result.picture),
    size: { width: result.picture.width, height: result.picture.height },
    history: [],
    empty: looksEmpty(result.plan),
  };
}

export function guessScale({ guess }: Pick<Analysis, 'guess'>): PlanScale {
  const reason = guess.from === 'doors' ? 'A guess: doors taken as 82 cm wide' : 'A guess from the thickness of the walls';
  return { metresPerPixel: 1 / guess.metre, source: 'guess', trusted: false, reason };
}

/** A written scale that would make the doors or walls absurd is not believed. */
function checked(scale: PlanScale, { plan, guess }: { plan: FoundPlan; guess: Analysis['guess'] }): PlanScale {
  const k = scale.metresPerPixel;
  const doors = plan.walls.flatMap((w) => w.openings).filter((o) => o.kind === 'door').map((o) => (o.to - o.from) * k).sort((a, b) => a - b);
  const door = doors[doors.length >> 1];
  if (door && (door < 0.5 || door > 1.7)) return { ...scale, trusted: false, reason: `${scale.reason}, but doors would be ${door.toFixed(1)} m wide` };
  if (scale.trusted || !door) return scale;
  // written once and it suits the doors
  return Math.abs(1 / guess.metre / k - 1) < 0.2 ? { ...scale, trusted: true } : scale;
}

const STOREYS: [RegExp, string][] = [
  [/\bbasement|\bcellar/i, 'Basement'],
  [/\bground\s*(floor|level|storey)/i, 'Ground floor'],
  [/\b(first|1st|upper)\s*(floor|level|storey)/i, 'First floor'],
  [/\b(second|2nd)\s*(floor|level|storey)/i, 'Second floor'],
  [/\b(third|3rd)\s*(floor|level|storey)/i, 'Third floor'],
  [/\b(attic|loft)/i, 'Attic'],
];

export function pageTitle(texts: PageText[], page: number): { title: string; titled: boolean } {
  const hits = [...texts].sort((a, b) => b.height - a.height).flatMap((t) => STOREYS.filter(([test]) => test.test(t.text)).map(([, name]) => name));
  return hits.length ? { title: hits[0], titled: true } : { title: `Page ${page}`, titled: false };
}
