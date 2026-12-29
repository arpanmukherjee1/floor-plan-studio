import { findMaterial } from '../../catalog/materials';
import type { Vec2 } from '../../types/model';
import { GROUND_Y } from '../constants';
import { borderPieces, deckBoards } from '../geometry/paving';
import { offsetPolygon, orient } from '../geometry/polygon';
import type { Random } from '../geometry/random';
import { BoardMesh } from '../mesh/BoardMesh';
import type { SolidBuilder } from '../mesh/solid';
import { SolidMesh } from '../mesh/SolidMesh';
import type { ZoneProps } from './Zones3D';

const FRAME = 0.14; // m, board laid round the edge
const THICKNESS = 0.028;

/** Timber deck of single boards inside a picture frame, over a dark gap. */
export function DeckZone({ zone, def, quality }: ZoneProps) {
  const top = GROUND_Y + Math.max(0.04, zone.height);
  const build = (board: () => SolidBuilder, r: Random) => {
    const outline = orient(zone.boundary);
    const lay = (piece: Vec2[], angle: number, y0: number, y1: number, bevel: number) => board().prism(piece, y0, y1, bevel, { angle, u: r() * 5, v: r() * 5 });
    for (const b of deckBoards(offsetPolygon(outline, -FRAME - 0.005))) lay(b.outline, b.angle, top - THICKNESS, top, 0.003);
    for (const piece of borderPieces(outline, -FRAME, 0, 3.6)) {
      const [p, q] = piece;
      const angle = Math.atan2(q.y - p.y, q.x - p.x);
      lay(piece, angle, top - THICKNESS, top, 0.003);
      // skirt down to the ground
      const inner = [p, q, { x: q.x + (piece[2].x - q.x) * 0.2, y: q.y + (piece[2].y - q.y) * 0.2 }, { x: p.x + (piece[3].x - p.x) * 0.2, y: p.y + (piece[3].y - p.y) * 0.2 }];
      if (top - THICKNESS > GROUND_Y + 0.03) lay(inner, angle, GROUND_Y - 0.02, top - THICKNESS - 0.004, 0);
    }
  };
  return (
    <>
      <BoardMesh def={def} quality={quality} deps={[zone.boundary, top]} build={build} />
      <SolidMesh
        def={findMaterial([], 'mat.metal.black')}
        quality={quality}
        castShadow={false}
        deps={[zone.boundary, top]}
        build={(b) => b.flat(offsetPolygon(orient(zone.boundary), -0.04), Math.max(GROUND_Y + 0.004, top - THICKNESS - 0.02))}
      />
    </>
  );
}
