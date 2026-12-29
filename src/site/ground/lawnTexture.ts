import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { between, seeded } from '../geometry/random';

/**
 * Mown lawn seen from above, painted blade by blade. The bundled grass scan is full of dead
 * leaves, which reads as a forest floor; this keeps the lawn green and matches the 3D blades.
 */

const PX = 1024;
export const LAWN_TILE = 1.6; // metres per repeat
/** Tip colours of the 3D blades, so near grass and far ground agree. */
export const BLADE = { hue: 77, sat: 31, light: 32 };

let cached: Texture | null = null;

export function lawnTexture(): Texture {
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PX;
  // kept in normal memory: a canvas on the graphics card turns blank when the card resets
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = 'hsl(74 27% 16%)';
  ctx.fillRect(0, 0, PX, PX);
  const r = seeded('lawn');
  ctx.lineCap = 'round';
  const blades = 17000;
  for (let i = 0; i < blades; i++) {
    const depth = i / blades; // later strokes lie on top and catch more light
    const x = r() * PX;
    const y = r() * PX;
    const a = r() * Math.PI * 2;
    const l = between(r, 18, 52);
    const bend = between(r, -0.5, 0.5);
    const dry = r() < 0.05;
    const hue = dry ? between(r, 48, 60) : BLADE.hue + between(r, -9, 12);
    const light = BLADE.light * (0.5 + 0.62 * depth) + between(r, -5, 6) + (dry ? 10 : 0);
    ctx.strokeStyle = `hsl(${hue} ${BLADE.sat + between(r, -8, 8)}% ${light}%)`;
    ctx.lineWidth = between(r, 1.6, 3.4);
    // repeat strokes that cross the border so the tile is seamless
    for (const ox of x < 60 ? [0, PX] : x > PX - 60 ? [0, -PX] : [0])
      for (const oy of y < 60 ? [0, PX] : y > PX - 60 ? [0, -PX] : [0]) {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(
          x + ox + Math.cos(a) * l * 0.5,
          y + oy + Math.sin(a) * l * 0.5,
          x + ox + Math.cos(a + bend) * l,
          y + oy + Math.sin(a + bend) * l,
        );
        ctx.stroke();
      }
  }
  // plain pixels: the path tracer of photo renders reads a canvas as black
  cached = new DataTexture(new Uint8Array(ctx.getImageData(0, 0, PX, PX).data), PX, PX);
  cached.magFilter = LinearFilter;
  cached.minFilter = LinearMipmapLinearFilter;
  cached.generateMipmaps = true;
  cached.needsUpdate = true;
  cached.wrapS = cached.wrapT = RepeatWrapping;
  cached.colorSpace = SRGBColorSpace;
  cached.anisotropy = 8;
  cached.repeat.setScalar(1 / LAWN_TILE);
  return cached;
}
