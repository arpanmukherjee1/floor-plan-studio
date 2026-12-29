import type { Vec2 } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { GROUND_Y } from '../constants';
import { borderPieces, deckBoards } from '../geometry/paving';
import { offsetPolygon, orient } from '../geometry/polygon';
import { seeded } from '../geometry/random';
import type { SolidBuilder } from '../mesh/solid';
import { SolidMesh } from '../mesh/SolidMesh';
import { boardOffset, grainRunsUp, outdoorTimber } from '../mesh/timber';
import type { ZoneProps } from './Zones3D';

const FRAME = 0.14; // m, board laid round the edge
const THICKNESS = 0.028;

/** Timber deck of single boards inside a picture frame, over a dark gap. */
export function DeckZone({ zone, def, quality }: ZoneProps) {
  const top = GROUND_Y + Math.max(0.04, zone.height);
  const turned = grainRunsUp(def);
  /** Texture frame along the board that puts (u, v) at its first corner. */
  const frame = (p: Vec2, along: number, u: number, v: number) => {
    const angle = along + (turned ? Math.PI / 2 : 0);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return { angle, u: u - (p.x * c + p.y * s), v: v - (-p.x * s + p.y * c) };
  };
  const build = (b: SolidBuilder) => {
    const r = seeded('deck');
    const outline = orient(zone.boundary);
    deckBoards(offsetPolygon(outline, -FRAME - 0.005)).forEach((board, i) => {
      const { u, v } = boardOffset(def, i, r);
      b.prism(board.outline, top - THICKNESS, top, 0.003, frame(board.outline[0], board.angle, u, v));
    });
    borderPieces(outline, -FRAME, 0, 3.6).forEach((piece, i) => {
      const [p, q] = piece;
      const angle = Math.atan2(q.y - p.y, q.x - p.x);
      const { u, v } = boardOffset(def, i, r);
      b.prism(piece, top - THICKNESS, top, 0.003, frame(p, angle, u, v));
      // skirt down to the ground
      const inner = [p, q, { x: q.x + (piece[2].x - q.x) * 0.2, y: q.y + (piece[2].y - q.y) * 0.2 }, { x: p.x + (piece[3].x - p.x) * 0.2, y: p.y + (piece[3].y - p.y) * 0.2 }];
      if (top - THICKNESS > GROUND_Y + 0.03) b.prism(inner, GROUND_Y - 0.02, top - THICKNESS - 0.004, 0, { angle, u, v });
    });
  };
  return (
    <>
      <SolidMesh def={outdoorTimber(def)} quality={quality} deps={[zone.boundary, top, def]} build={build} />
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
