import { resolveWallJoints } from '../../geometry/wallJoints';
import { buildOpening } from './openingShell';
import { buildRoom } from './roomShell';
import type { ShellFloor, ShellNode, ShellOptions } from './types';
import { buildWall, fitOpenings, isDrawable } from './wallShell';

/** One storey -> everything built into it. No React, no materials: just geometry and finish ids. */
export function buildShell(floor: ShellFloor, opts: ShellOptions): ShellNode[] {
  const nodes: ShellNode[] = [];
  const joints = resolveWallJoints(floor.walls);
  for (const wall of floor.walls.filter(isDrawable)) {
    const j = joints.get(wall.id)!;
    const fitted = fitOpenings(wall, j, floor.openings, floor.rooms);
    nodes.push(buildWall(wall, j, fitted, floor, opts));
    for (const f of fitted) {
      const node = buildOpening(f, wall, opts.detail);
      if (node) nodes.push(node);
    }
  }
  for (const room of floor.rooms) if (room.boundary.length >= 3) nodes.push(buildRoom(room, floor, opts));
  return nodes;
}

/** Free GPU memory. Doors and windows are shared through the cache in openingShell.ts and stay. */
export function disposeShell(nodes: ShellNode[]): void {
  for (const n of nodes) if (n.ref.type !== 'opening') for (const p of n.parts) p.geometry.dispose();
}
