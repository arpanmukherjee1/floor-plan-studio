import type { PageText } from '../types';
import type { Vec2 } from '../../types/model';
import { readLength } from './readScale';

/** Words on the drawing that name a room. */

export interface RoomLabel {
  name: string;
  at: Vec2;
  /** Read from the drawing, not typed. */
  drawn?: boolean;
}

const SHORT: Record<string, string> = {
  br: 'Bedroom', bed: 'Bedroom', bdrm: 'Bedroom', mbr: 'Main bedroom', lr: 'Living room', living: 'Living room', dr: 'Dining room', dining: 'Dining room', kit: 'Kitchen', k: 'Kitchen',
  bath: 'Bathroom', ba: 'Bathroom', wc: 'WC', cl: 'Closet', clo: 'Closet', wic: 'Walk-in wardrobe', util: 'Utility room', ent: 'Entrance', lndry: 'Laundry',
};
const NOT_A_ROOM = /scale|floor plan|ground floor|first floor|second floor|drawing|project|date|sheet|north|\bup\b|\bdn\b|\bdown\b|area|total|level|door|window|wall|\bsq\b|m²|m2|http|@|copyright|©/i;

export function roomLabels(texts: PageText[]): RoomLabel[] {
  const words = texts.filter((t) => Math.abs(Math.sin(t.angle)) < 0.1 && isName(t.text));
  const used = new Set<PageText>();
  const out: RoomLabel[] = [];
  for (const t of words) {
    if (used.has(t)) continue;
    const lines = [t];
    // a name on two lines
    for (const o of words) {
      const last = lines.at(-1)!;
      if (o === t || used.has(o) || o.at.y <= last.at.y || o.at.y - last.at.y > last.height * 1.7 || Math.abs(o.at.x - t.at.x) > (t.width + o.width) * 0.35 || Math.abs(o.height / t.height - 1) > 0.15) continue;
      lines.push(o);
    }
    lines.forEach((l) => used.add(l));
    out.push({ name: tidy(lines.map((l) => l.text).join(' ')), at: { x: t.at.x, y: (t.at.y + lines.at(-1)!.at.y) / 2 } });
  }
  return out;
}

function isName(text: string): boolean {
  const s = text.trim();
  if (s.length > 32 || readLength(s) || NOT_A_ROOM.test(s)) return false;
  const letters = s.replace(/[^\p{L}]/gu, '');
  return letters.length > s.length * 0.55 && (letters.length >= 3 || s.replace(/[^a-z]/gi, '').toLowerCase() in SHORT);
}

export function tidy(text: string): string {
  const s = text.replace(/\s+/g, ' ').trim();
  const m = s.match(/^([\p{L}.\s]+?)[\s.]*(\d*)$/u);
  const known = m && SHORT[m[1].replace(/[^a-z]/gi, '').toLowerCase()];
  if (known) return m[2] ? `${known} ${m[2]}` : known;
  if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
  const lower = s.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
