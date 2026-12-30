import { pointInPolygon } from '../geometry/roomFaces';
import { polygonCentroid } from '../geometry/rooms';
import { rescale } from '../scan/review/draftOps';
import type { PlanDraft } from '../scan/types';
import type { Vec2 } from '../types/model';
import type { RoomLabel } from './pdf/roomLabels';
import type { PlanScale } from './types';

/** One imported page while it is being checked. */

/** What the person changes, and undo restores. Names are in plan metres; `scale.metresPerPixel` equals the draft's placement scale. */
export interface SheetEdit {
  draft: PlanDraft;
  names: RoomLabel[];
  scale: PlanScale;
  /** What Claude added, once asked. */
  improved?: string;
}

export interface Sheet extends SheetEdit {
  id: string;
  title: string;
  /** Title was read from the drawing, so it can name the storey. */
  titled: boolean;
  /** Page of the PDF, null for a picture. */
  page: number | null;
  quarters: number;
  picture: Blob;
  size: { width: number; height: number };
  history: SheetEdit[];
  /** Nothing like a plan was found. */
  empty: boolean;
}

export const editOf = ({ draft, names, scale, improved }: Sheet): SheetEdit => ({ draft, names, scale, improved });

/** Everything grows by `k`, except heights: a plan does not show those. */
export function scaleSheet(s: SheetEdit, k: number, source: Pick<PlanScale, 'source' | 'reason' | 'trusted'>): SheetEdit {
  const draft = rescale(s.draft, k);
  if (draft === s.draft) return s;
  const { offset, scale } = draft.placement;
  return {
    draft: {
      ...draft,
      height: s.draft.height,
      openings: draft.openings.map((o, i) => ({ ...o, height: s.draft.openings[i].height, sillHeight: s.draft.openings[i].sillHeight })),
      items: draft.items.map((o, i) => ({ ...o, size: { ...o.size, h: s.draft.items[i].size.h } })),
      placement: { rotation: 0, scale, offset: { ...offset, y: 0 } },
    },
    names: s.names.map((n) => ({ ...n, at: { x: n.at.x * k, y: n.at.y * k } })),
    scale: { ...source, metresPerPixel: scale },
  };
}

export function nameIn(names: RoomLabel[], outline: Vec2[]): string | undefined {
  const inside = [...new Set(names.filter((n) => pointInPolygon(n.at, outline)).map((n) => n.name))];
  return inside.length ? inside.slice(0, 2).join(' / ') : undefined;
}

/** The name can be read in the picture itself. */
export const nameIsDrawn = (names: RoomLabel[], outline: Vec2[]): boolean => names.some((n) => n.drawn && pointInPolygon(n.at, outline));

export function renameRoom(names: RoomLabel[], outline: Vec2[], name: string): RoomLabel[] {
  const others = names.filter((n) => !pointInPolygon(n.at, outline));
  return name.trim() ? [...others, { name: name.trim(), at: insidePoint(outline) }] : others;
}

function insidePoint(outline: Vec2[]): Vec2 {
  const middle = polygonCentroid(outline);
  if (pointInPolygon(middle, outline)) return middle;
  for (let i = 0; i < outline.length; i++)
    for (let j = i + 2; j < outline.length; j++) {
      const p = { x: (outline[i].x + outline[j].x) / 2, y: (outline[i].y + outline[j].y) / 2 };
      if (pointInPolygon(p, outline)) return p;
    }
  return outline[0];
}
