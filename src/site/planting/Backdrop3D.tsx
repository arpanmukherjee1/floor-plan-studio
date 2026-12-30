import { useMemo } from 'react';
import type { Quality, Vec2 } from '../../types/model';
import { GROUND_Y } from '../constants';
import { between, seeded } from '../geometry/random';
import { distantTrees } from './plants';
import { InstancedPlants } from './Plants3D';
import type { Plant } from './plantingPlan';

const SECTORS = 8; // separate meshes per direction, so only the trees in view are drawn

type Spot = Pick<Plant, 'x' | 'y' | 'turn' | 'scale'>;

/** Woods and copses far outside the plot, so the garden doesn't end at a bare horizon. `clear` holds the streets. */
export function Backdrop3D({ center, reach, clear, quality }: { center: Vec2; /** half the size of what is built, m */ reach: number; clear: (p: Vec2) => boolean; quality: Quality }) {
  const groups = useMemo(() => {
    const r = seeded('backdrop');
    const out0 = Math.max(0, reach - 35); // larger sites push the fields and woods back
    const out: Spot[][][] = distantTrees().map(() => Array.from({ length: SECTORS }, () => []));
    const put = (a: number, d: number, scale: number, kind = Math.floor(r() * out.length)) => {
      const spot = { x: center.x + Math.cos(a) * d, y: center.y + Math.sin(a) * d, turn: r() * 6.28, scale };
      const sector = Math.floor(((a / (Math.PI * 2) + 1) % 1) * SECTORS);
      if (clear(spot)) out[kind][sector].push(spot);
    };
    // the wood's edge swings in and out, and its height with it
    const edge = (a: number) => 118 + out0 + 14 * Math.sin(a * 3 + 1) + 7 * Math.sin(a * 7);
    const WOOD = Math.round(260 * (1 + out0 / 118));
    for (let i = 0; i < WOOD; i++) {
      const a = ((i + r()) / WOOD) * Math.PI * 2;
      const back = r();
      put(a, edge(a) + back * 26, between(r, 0.65, 1) * (0.85 + 0.35 * back) * (1 + 0.18 * Math.sin(a * 5)));
      if (i % 2) put(a, edge(a) - between(r, 1, 5), between(r, 0.28, 0.5), 2); // bushes along the edge
    }
    // copses and single trees in the fields
    for (let i = 0; i < 9; i++) {
      const a = ((i + r() * 0.8) / 9) * Math.PI * 2;
      const d = out0 + between(r, 62, 92);
      const n = 1 + Math.floor(r() * 6);
      for (let k = 0; k < n; k++) put(a + (k - n / 2) * between(r, 0.03, 0.06), d + between(r, -4, 4), between(r, 0.45, 0.85));
    }
    return out;
  }, [center.x, center.y, reach, clear]);
  return (
    <group>
      {distantTrees().flatMap((part, kind) =>
        groups[kind].map((spots, s) => spots.length > 0 && <InstancedPlants key={`${kind}-${s}`} part={part} plants={spots} y={GROUND_Y} quality={quality} shadows={false} />),
      )}
    </group>
  );
}
