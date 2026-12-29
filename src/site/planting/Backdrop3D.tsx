import { useMemo } from 'react';
import type { Quality, Vec2 } from '../../types/model';
import { GROUND_Y } from '../constants';
import { between, seeded } from '../geometry/random';
import { distantTrees } from './plants';
import { InstancedPlants } from './Plants3D';

const SECTORS = 8; // separate meshes per direction, so only the trees in view are drawn

interface Spot {
  x: number;
  y: number;
  turn: number;
  scale: number;
}

/** Belts of trees far outside the plot, so the garden doesn't end at a bare horizon. */
export function Backdrop3D({ center, quality }: { center: Vec2; quality: Quality }) {
  const groups = useMemo(() => {
    const r = seeded('backdrop');
    const out: Spot[][][] = distantTrees().map(() => Array.from({ length: SECTORS }, () => []));
    const ring = (n: number, near: number, far: number, lo: number, hi: number, kind?: number) => {
      for (let i = 0; i < n; i++) {
        const t = (i + r() * 0.9) / n;
        const a = t * Math.PI * 2;
        const d = between(r, near, far);
        const spot = { x: center.x + Math.cos(a) * d, y: center.y + Math.sin(a) * d, turn: r() * 6.28, scale: between(r, lo, hi) };
        out[kind ?? Math.floor(r() * out.length)][Math.floor(t * SECTORS) % SECTORS].push(spot);
      }
    };
    ring(120, 108, 126, 0.45, 0.8, 2); // undergrowth closes the gaps between trunks
    ring(130, 98, 124, 0.8, 1.25);
    ring(26, 72, 96, 0.7, 1.05);
    return out;
  }, [center.x, center.y]);
  return (
    <group>
      {distantTrees().flatMap((parts, kind) =>
        parts.flatMap((part, p) =>
          groups[kind].map((spots, s) => (
            <InstancedPlants key={`${kind}-${p}-${s}`} part={part} plants={spots} y={GROUND_Y} quality={quality} shadows={false} haze={0.12} />
          )),
        ),
      )}
    </group>
  );
}
