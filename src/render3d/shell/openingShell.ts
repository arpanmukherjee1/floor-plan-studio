import { wallAngle } from '../../geometry/walls';
import type { Opening, Wall } from '../../types/model';
import { buildDoor } from './doors';
import { PartBin } from './partBin';
import type { FittedOpening } from './wallShell';
import type { ShellLeaf, ShellNode, ShellPart } from './types';
import { buildWindow } from './windows';

/** What door and window builders need. Local frame: x along the wall from the opening's centre, y up from the floor, +z left. */
export interface OpeningFrame {
  width: number;
  y0: number;
  y1: number;
  wallDepth: number;
  outside: 1 | -1 | 0; // side facing outdoors
  detail: boolean;
}

/** Door or window of a wall, or nothing for a plain opening. */
export function buildOpening(f: FittedOpening, wall: Wall, detail: boolean): ShellNode | null {
  if (f.opening.kind === 'opening') return null;
  const { hole } = f;
  const frame: OpeningFrame = {
    width: hole.x1 - hole.x0,
    y0: hole.y0,
    y1: hole.y1,
    wallDepth: wall.thickness,
    outside: f.outside,
    detail,
  };
  const theta = wallAngle(wall);
  const along = (hole.x0 + hole.x1) / 2;
  return {
    ref: { type: 'opening', id: f.opening.id },
    position: [wall.start.x + Math.cos(theta) * along, 0, wall.start.y + Math.sin(theta) * along],
    rotationY: -theta,
    ...openingParts(f.opening, frame),
  };
}

/**
 * Equal doors and windows share geometry, and dragging one along its wall rebuilds nothing.
 * Disposing on overflow is safe: three uploads a geometry again if it is still on screen.
 */
interface Built {
  parts: ShellPart[];
  leaves: ShellLeaf[];
}
const cache = new Map<string, Built>();
const CACHE_LIMIT = 200;

function openingParts(o: Opening, frame: OpeningFrame): Built {
  const key = JSON.stringify([o.kind, o.style, o.materialId, o.width, o.height, o.flipHinge, o.flipFacing, Object.values(frame).map((v) => (typeof v === 'number' ? +v.toFixed(4) : v))]);
  let built = cache.get(key);
  if (!built) {
    if (cache.size >= CACHE_LIMIT) {
      for (const list of cache.values()) for (const p of [list, ...list.leaves].flatMap((l) => l.parts)) p.geometry.dispose();
      cache.clear();
    }
    const bin = new PartBin();
    const leaves = o.kind === 'door' ? buildDoor(bin, o, frame) : [];
    if (o.kind !== 'door') buildWindow(bin, o, frame);
    cache.set(key, (built = { parts: bin.parts(), leaves }));
  }
  return built;
}
