import { at, item, type Storey } from '../layout';
import { Lines } from './markings';

/** Pallet racking: runs of bays along x with aisles between, and the paint that goes with them. */

export const RACK = { bay: 2.8, depth: 1.1, flue: 0.25 };

export interface RackArea {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Width of the driving aisles: 3.2 m suits a reach truck, 4 m a counterbalance truck. */
  aisle: number;
  height: number;
  /** Share of pallet places in use, 0..1. */
  fill: number;
}

/** Rows as y positions with the way they face: single racks at the edges, back-to-back pairs between. */
export function rackRows(y0: number, y1: number, aisle: number): { y: number; turn: number }[] {
  const pair = 2 * RACK.depth + RACK.flue;
  const free = y1 - y0 - 2 * RACK.depth - aisle;
  if (free < 0) return y1 - y0 >= RACK.depth + aisle ? [{ y: y0 + RACK.depth / 2, turn: 0 }] : [];
  const pairs = Math.max(0, Math.floor(free / (pair + aisle)));
  const gap = (y1 - y0 - 2 * RACK.depth - pairs * pair) / (pairs + 1);
  const rows = [{ y: y0 + RACK.depth / 2, turn: 0 }];
  for (let i = 0; i < pairs; i++) {
    const top = y0 + RACK.depth + gap + i * (pair + gap);
    rows.push({ y: top + RACK.depth / 2, turn: 180 }, { y: top + RACK.depth * 1.5 + RACK.flue, turn: 0 });
  }
  rows.push({ y: y1 - RACK.depth / 2, turn: 180 });
  return rows;
}

/** Places racking and returns how many pallet places it has. */
export function addRacking(storey: Storey, a: RackArea): number {
  const bays = Math.floor((a.x1 - a.x0 - 0.12) / RACK.bay);
  if (bays < 1) return 0;
  const levels = Math.max(1, Math.min(8, Math.floor((a.height - 0.5) / 1.65)));
  // runs longer than this are cut for a cross aisle, so nobody walks half a kilometre round
  const runs = bays > 16 ? [Math.ceil(bays / 2) - 1, Math.floor(bays / 2) - 1] : [bays];
  const cross = runs.length > 1 ? a.x1 - a.x0 - runs.reduce((s, n) => s + n * RACK.bay + 0.12, 0) : 0;
  let places = 0;
  const lines = new Lines({ width: 0.1, color: '#e3b22e' });
  rackRows(a.y0, a.y1, a.aisle).forEach((row, r) => {
    let x = a.x0;
    runs.forEach((n, i) => {
      const width = +(n * RACK.bay + 0.12).toFixed(2);
      item(storey, 'industry.rack', x + width / 2, row.y, row.turn, { params: { width, levels, fill: Math.round(a.fill * 100), seed: r * 2 + i + 1 } });
      const front = row.y + (row.turn ? -1 : 1) * (RACK.depth / 2 + 0.15);
      lines.line('Aisle line', at(x, front), at(x + width, front));
      x += width + cross;
      places += n * 3 * levels;
    });
  });
  storey.markings.push(...lines.list);
  return places;
}
