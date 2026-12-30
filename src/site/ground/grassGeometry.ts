import { BufferAttribute, BufferGeometry, Color, SRGBColorSpace } from 'three';
import { shareCorners } from '../../render3d/materials/shareCorners';
import { between, seeded } from '../geometry/random';
import { BLADE } from './lawnTexture';

/** Tufts of grass blades: a fine one for close up and a coarser, wider one further away. */

interface TuftSpec {
  blades: number;
  spread: number; // m
  width: number; // m
  segments: 1 | 2;
}

const NEAR: TuftSpec = { blades: 9, spread: 0.055, width: 0.0048, segments: 2 };
const FAR: TuftSpec = { blades: 6, spread: 0.1, width: 0.012, segments: 1 };

function tuft({ blades, spread, width, segments }: TuftSpec): BufferGeometry {
  const r = seeded(`tuft${blades}`);
  const pos: number[] = [];
  const col: number[] = [];
  const root = new Color().setHSL(BLADE.hue / 360, 0.32, 0.16, SRGBColorSpace);
  const vertex = (x: number, y: number, z: number, tip: Color, t: number) => {
    pos.push(x, y, z);
    const c = root.clone().lerp(tip, Math.sqrt(t));
    col.push(c.r, c.g, c.b);
  };
  for (let i = 0; i < blades; i++) {
    const bx = (r() - 0.5) * 2 * spread;
    const bz = (r() - 0.5) * 2 * spread;
    const h = between(r, 0.028, 0.058);
    const a = r() * Math.PI * 2;
    const lean = between(r, 0.15, 0.75) * h;
    const face = a + Math.PI / 2 + between(r, -0.5, 0.5);
    const sx = (Math.cos(face) * width) / 2;
    const sz = (Math.sin(face) * width) / 2;
    const tip = new Color().setHSL((BLADE.hue + between(r, -10, 10)) / 360, BLADE.sat / 100, (BLADE.light + between(r, -3, 7)) / 100, SRGBColorSpace);
    const at = (t: number) => ({ x: bx + Math.cos(a) * lean * t * t, y: h * t - 0.004, z: bz + Math.sin(a) * lean * t * t, t });
    const p0 = at(0);
    const pm = at(0.55);
    const p1 = at(1);
    if (segments === 2) {
      const w = 0.8;
      vertex(p0.x - sx, p0.y, p0.z - sz, tip, 0);
      vertex(p0.x + sx, p0.y, p0.z + sz, tip, 0);
      vertex(pm.x + sx * w, pm.y, pm.z + sz * w, tip, pm.t);
      vertex(p0.x - sx, p0.y, p0.z - sz, tip, 0);
      vertex(pm.x + sx * w, pm.y, pm.z + sz * w, tip, pm.t);
      vertex(pm.x - sx * w, pm.y, pm.z - sz * w, tip, pm.t);
      vertex(pm.x - sx * w, pm.y, pm.z - sz * w, tip, pm.t);
      vertex(pm.x + sx * w, pm.y, pm.z + sz * w, tip, pm.t);
      vertex(p1.x, p1.y, p1.z, tip, 1);
    } else {
      vertex(p0.x - sx, p0.y, p0.z - sz, tip, 0.25);
      vertex(p0.x + sx, p0.y, p0.z + sz, tip, 0.25);
      vertex(p1.x, p1.y, p1.z, tip, 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  // lit like the ground it stands on, so blades and lawn texture match from every side
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return shareCorners(g);
}

let made: { near: BufferGeometry; far: BufferGeometry } | null = null;
export const grassTufts = () => (made ??= { near: tuft(NEAR), far: tuft(FAR) });
