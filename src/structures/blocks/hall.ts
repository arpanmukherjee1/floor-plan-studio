import type { Id, RoofSettings } from '../../types/model';
import { OPEN_CEILING_ID } from '../../catalog/materials';
import { at, item, shell, type LayoutWall, type SideName, type Sketch, type Storey } from '../layout';
import { addFrame, clearHeight, type FrameSpec } from './frame';

/** A single-storey hall centred on the origin: cladding, structural frame, roof, rooflights and lamps. */

export interface HallSpec {
  /** Outside size; the frames span the width. The longer side should be the length. */
  length: number;
  width: number;
  /** Eaves height. */
  height: number;
  bay: number;
  frame: FrameSpec['kind'];
  innerRows?: number;
  /** 0 = flat roof behind a parapet. */
  pitchDeg?: number;
  overhang?: number;
  name: string;
  outside: Id;
  inside: Id;
  floor: Id;
  steel: Id;
  roofMaterial?: Id;
  section?: FrameSpec['section'];
  rails?: boolean;
  bracing?: boolean;
  rooflights?: boolean;
  lamps?: boolean;
  thickness?: number;
}

export interface Hall {
  storey: Storey;
  walls: Record<SideName, LayoutWall>;
  /** Free height under the structure. */
  clear: number;
  /** Half the clear inside length and width. */
  hx: number;
  hy: number;
}

const FASCIA = 0.18; // see site/geometry/roof.ts

export function addHall(s: Sketch, h: HallSpec): Hall {
  const t = h.thickness ?? 0.2;
  const storey = s.storey(h.height);
  const [x, y] = [h.length / 2 - t / 2, h.width / 2 - t / 2];
  const walls = shell(storey, -x, -y, x, y, { thickness: t, height: h.height, inside: h.inside, outside: h.outside });
  const [hx, hy] = [h.length / 2 - t, h.width / 2 - t];
  const pitch = h.pitchDeg ?? 0;
  const overhang = pitch ? (h.overhang ?? 0.3) : 0;
  const tan = Math.tan((pitch * Math.PI) / 180);
  const roofAt = (py: number) => (pitch ? h.height + FASCIA - 0.03 + (overhang + h.width / 2 - Math.abs(py)) * tan : h.height - 0.02);
  const frame: FrameSpec = { length: 2 * hx, width: 2 * hy, bay: h.bay, roofAt, kind: h.frame, innerRows: h.innerRows, steel: h.steel, rails: h.rails, bracing: h.bracing, section: h.section, secondary: h.section === 'rect' ? h.steel : 'mat.steel.galvanised' };
  addFrame(storey, frame);
  storey.rooms.push({ at: at(0, 0), name: h.name, floor: h.floor, ceiling: pitch ? OPEN_CEILING_ID : 'mat.sheet.white' });
  const roof: RoofSettings = { kind: pitch ? 'gable' : 'flat', pitchDeg: pitch || 5, overhang, materialId: h.roofMaterial ?? 'mat.sheet.grey' };
  s.site = { ...s.site, roof, facadeMaterialId: h.outside };

  const clear = clearHeight(frame);
  if (h.rooflights) {
    // translucent strips in every second bay, across the building
    const n = Math.max(1, Math.round((2 * hx) / 12));
    const rows = pitch ? [-0.5, 0.5] : [-0.6, 0, 0.6];
    for (let i = 0; i < n; i++)
      for (const r of rows) {
        const cx = -hx + ((i + 0.5) / n) * 2 * hx;
        const [y0, y1] = [r * hy - Math.min(3, hy * 0.18), r * hy + Math.min(3, hy * 0.18)];
        storey.members.push({ kind: 'beam', from: { x: cx, y: roofAt(y0) - 0.03, z: y0 }, to: { x: cx, y: roofAt(y1) - 0.03, z: y1 }, section: { shape: 'rect', w: 1.2, d: 0.03 }, materialId: 'mat.fixed.rooflight', label: 'Rooflight', auto: true });
      }
  }
  if (h.lamps !== false) {
    const gap = Math.max(7, h.height * 1.1);
    const [nx, ny] = [Math.max(1, Math.round((2 * hx) / gap)), Math.max(1, Math.round((2 * hy) / gap))];
    for (let i = 0; i < nx; i++)
      for (let k = 0; k < ny; k++) item(storey, 'industry.highbay', -hx + ((i + 0.5) / nx) * 2 * hx, -hy + ((k + 0.5) / ny) * 2 * hy, 0, { z: clear - h.height + 0.1 });
  }
  return { storey, walls, clear, hx, hy };
}
