import { CanvasTexture, LinearSRGBColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
import type { MaterialCategory, MaterialDef } from '../types/model';

/**
 * Procedural surface textures, generated on a 2D canvas at first use and cached.
 *
 * Why procedural: the app is local-first and the headless test runner uses SwiftShader with no
 * network, so we can't depend on fetching HDR/texture image files. Canvas textures are fully
 * self-contained and upload fine to a software WebGL context. They give walls/floors real grain,
 * grout and weave (instead of flat color), plus matching normal + roughness maps for depth.
 *
 * Tiling: floor/ceiling meshes use shapeGeometry whose UVs are in METERS, so a constant
 * `repeat` gives a fixed real-world tile size regardless of room size. Walls (box UVs 0..1) get
 * categories whose detail is fine/among noise, where exact scale doesn't read.
 */

export interface GeneratedTexture {
  map: CanvasTexture;
  normalMap?: CanvasTexture;
  roughnessMap?: CanvasTexture;
  /** baked normalScale strength */
  normalScale: number;
}

const SIZE = 256;
const cache = new Map<string, GeneratedTexture | null>();

type RGB = [number, number, number];

function hexToRgb(hex: string): RGB {
  const c = hex.replace('#', '');
  const n = parseInt(c.length === 3 ? c.replace(/(.)/g, '$1$1') : c, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const css = (r: number, g: number, b: number) => `rgb(${clamp(r)},${clamp(g)},${clamp(b)})`;
const scaleRgb = ([r, g, b]: RGB, f: number): RGB => [r * f, g * f, b * f];

function ctx2d(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

/** Deterministic-ish PRNG so a given material always generates the same texture. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function seedFrom(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Sprinkle subtle per-pixel value noise over the whole canvas. */
function addNoise(ctx: CanvasRenderingContext2D, amount: number, rand: () => number) {
  const img = ctx.getImageData(0, 0, SIZE, SIZE);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * 2 * amount;
    d[i] = clamp(d[i] + n);
    d[i + 1] = clamp(d[i + 1] + n);
    d[i + 2] = clamp(d[i + 2] + n);
  }
  ctx.putImageData(img, 0, 0);
}

/** Convert a grayscale height canvas into a tangent-space normal map (Sobel). */
function heightToNormal(height: CanvasRenderingContext2D, strength: number): CanvasTexture {
  const src = height.getImageData(0, 0, SIZE, SIZE).data;
  const { canvas, ctx } = ctx2d();
  const out = ctx.createImageData(SIZE, SIZE);
  const o = out.data;
  const at = (x: number, y: number) => {
    const xx = (x + SIZE) % SIZE;
    const yy = (y + SIZE) % SIZE;
    return src[(yy * SIZE + xx) * 4] / 255;
  };
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx =
        at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1) - at(x + 1, y - 1) - 2 * at(x + 1, y) - at(x + 1, y + 1);
      const dy =
        at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1) - at(x - 1, y + 1) - 2 * at(x, y + 1) - at(x + 1, y + 1);
      const nx = dx * strength;
      const ny = dy * strength;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      const i = (y * SIZE + x) * 4;
      o[i] = clamp(((nx / len) * 0.5 + 0.5) * 255);
      o[i + 1] = clamp(((ny / len) * 0.5 + 0.5) * 255);
      o[i + 2] = clamp(((nz / len) * 0.5 + 0.5) * 255);
      o[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = LinearSRGBColorSpace;
  return tex;
}

/** Grayscale canvas -> roughness map (CanvasTexture, linear). */
function grayToRoughness(gray: HTMLCanvasElement): CanvasTexture {
  const tex = new CanvasTexture(gray);
  tex.colorSpace = LinearSRGBColorSpace;
  return tex;
}

function albedoTex(canvas: HTMLCanvasElement): CanvasTexture {
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Per-category generators
// ---------------------------------------------------------------------------

function buildWood(base: RGB, rand: () => number): GeneratedTexture {
  const albedo = ctx2d();
  const height = ctx2d();
  const planks = 6;
  const ph = SIZE / planks;
  height.ctx.fillStyle = '#bbbbbb';
  height.ctx.fillRect(0, 0, SIZE, SIZE);
  for (let p = 0; p < planks; p++) {
    const y = p * ph;
    const shade = 0.86 + rand() * 0.26;
    const [r, g, b] = scaleRgb(base, shade);
    albedo.ctx.fillStyle = css(r, g, b);
    albedo.ctx.fillRect(0, y, SIZE, ph);
    // grain streaks along the plank
    const streaks = 22;
    for (let i = 0; i < streaks; i++) {
      const gy = y + rand() * ph;
      const dark = rand() < 0.5;
      albedo.ctx.strokeStyle = `rgba(${dark ? 40 : 255},${dark ? 26 : 250},${dark ? 12 : 235},${0.04 + rand() * 0.07})`;
      albedo.ctx.lineWidth = 1 + rand() * 1.5;
      albedo.ctx.beginPath();
      const amp = 3 + rand() * 6;
      for (let x = 0; x <= SIZE; x += 16) {
        const yy = gy + Math.sin((x / SIZE) * Math.PI * (2 + rand() * 2)) * amp;
        x === 0 ? albedo.ctx.moveTo(x, yy) : albedo.ctx.lineTo(x, yy);
      }
      albedo.ctx.stroke();
    }
    // plank seam (groove) — dark in albedo, low in height
    albedo.ctx.fillStyle = 'rgba(0,0,0,0.35)';
    albedo.ctx.fillRect(0, y, SIZE, 2);
    height.ctx.fillStyle = '#404040';
    height.ctx.fillRect(0, y, SIZE, 3);
  }
  addNoise(albedo.ctx, 8, rand);
  // roughness: satin-finished wood (a touch glossy so it catches window/lamp reflections)
  const rough = ctx2d();
  rough.ctx.fillStyle = '#9c9c9c';
  rough.ctx.fillRect(0, 0, SIZE, SIZE);
  addNoise(rough.ctx, 18, rand);
  return {
    map: albedoTex(albedo.canvas),
    normalMap: heightToNormal(height.ctx, 1.2),
    roughnessMap: grayToRoughness(rough.canvas),
    normalScale: 0.5,
  };
}

function buildTile(base: RGB, rand: () => number): GeneratedTexture {
  const albedo = ctx2d();
  const height = ctx2d();
  const tiles = 4;
  const t = SIZE / tiles;
  const grout = 7;
  const groutRgb = scaleRgb(base, 0.6);
  albedo.ctx.fillStyle = css(...groutRgb);
  albedo.ctx.fillRect(0, 0, SIZE, SIZE);
  height.ctx.fillStyle = '#202020'; // grout low
  height.ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < tiles; i++) {
    for (let j = 0; j < tiles; j++) {
      const x = i * t + grout / 2;
      const y = j * t + grout / 2;
      const s = t - grout;
      const shade = 0.95 + rand() * 0.1;
      albedo.ctx.fillStyle = css(...scaleRgb(base, shade));
      albedo.ctx.fillRect(x, y, s, s);
      height.ctx.fillStyle = '#e8e8e8'; // tile high
      height.ctx.fillRect(x, y, s, s);
    }
  }
  addNoise(albedo.ctx, 5, rand);
  // roughness: tile glossy (dark/low rough), grout matte (light/high rough)
  const rough = ctx2d();
  rough.ctx.fillStyle = '#d0d0d0'; // grout rough
  rough.ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < tiles; i++)
    for (let j = 0; j < tiles; j++) {
      rough.ctx.fillStyle = '#3a3a3a'; // tile smooth
      rough.ctx.fillRect(i * t + grout / 2, j * t + grout / 2, t - grout, t - grout);
    }
  return {
    map: albedoTex(albedo.canvas),
    normalMap: heightToNormal(height.ctx, 2.2),
    roughnessMap: grayToRoughness(rough.canvas),
    normalScale: 0.8,
  };
}

function buildStone(base: RGB, rand: () => number): GeneratedTexture {
  const albedo = ctx2d();
  albedo.ctx.fillStyle = css(...base);
  albedo.ctx.fillRect(0, 0, SIZE, SIZE);
  // veins
  for (let i = 0; i < 14; i++) {
    const light = rand() < 0.5;
    albedo.ctx.strokeStyle = light
      ? `rgba(255,255,255,${0.05 + rand() * 0.12})`
      : `rgba(60,55,50,${0.05 + rand() * 0.1})`;
    albedo.ctx.lineWidth = 0.5 + rand() * 2.5;
    albedo.ctx.beginPath();
    let x = rand() * SIZE;
    let y = rand() * SIZE;
    albedo.ctx.moveTo(x, y);
    const steps = 6 + Math.floor(rand() * 5);
    for (let s = 0; s < steps; s++) {
      x += (rand() - 0.5) * SIZE * 0.5;
      y += (rand() - 0.5) * SIZE * 0.5;
      albedo.ctx.lineTo(x, y);
    }
    albedo.ctx.stroke();
  }
  addNoise(albedo.ctx, 6, rand);
  const rough = ctx2d();
  rough.ctx.fillStyle = '#666666';
  rough.ctx.fillRect(0, 0, SIZE, SIZE);
  addNoise(rough.ctx, 30, rand);
  return { map: albedoTex(albedo.canvas), roughnessMap: grayToRoughness(rough.canvas), normalScale: 0.2 };
}

function buildPlaster(base: RGB, rand: () => number): GeneratedTexture {
  const albedo = ctx2d();
  albedo.ctx.fillStyle = css(...base);
  albedo.ctx.fillRect(0, 0, SIZE, SIZE);
  addNoise(albedo.ctx, 6, rand);
  // very subtle height for orange-peel
  const height = ctx2d();
  height.ctx.fillStyle = '#808080';
  height.ctx.fillRect(0, 0, SIZE, SIZE);
  addNoise(height.ctx, 60, rand);
  return { map: albedoTex(albedo.canvas), normalMap: heightToNormal(height.ctx, 0.3), normalScale: 0.12 };
}

function buildFabric(base: RGB, rand: () => number): GeneratedTexture {
  const albedo = ctx2d();
  albedo.ctx.fillStyle = css(...base);
  albedo.ctx.fillRect(0, 0, SIZE, SIZE);
  // weave: faint perpendicular hatching
  const height = ctx2d();
  height.ctx.fillStyle = '#808080';
  height.ctx.fillRect(0, 0, SIZE, SIZE);
  const step = 6;
  for (let x = 0; x < SIZE; x += step) {
    height.ctx.strokeStyle = (x / step) % 2 ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.25)';
    height.ctx.beginPath();
    height.ctx.moveTo(x, 0);
    height.ctx.lineTo(x, SIZE);
    height.ctx.stroke();
  }
  for (let y = 0; y < SIZE; y += step) {
    height.ctx.strokeStyle = (y / step) % 2 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)';
    height.ctx.beginPath();
    height.ctx.moveTo(0, y);
    height.ctx.lineTo(SIZE, y);
    height.ctx.stroke();
  }
  addNoise(albedo.ctx, 7, rand);
  return { map: albedoTex(albedo.canvas), normalMap: heightToNormal(height.ctx, 0.6), normalScale: 0.25 };
}

// repeat per category (in the surface's UV space). Floors/ceilings use meter UVs.
const REPEAT: Partial<Record<MaterialCategory, [number, number]>> = {
  wood: [0.45, 0.45], // ~2.2m tile
  tile: [0.6, 0.6],
  stone: [0.35, 0.35],
  paint: [1.5, 1.5],
  fabric: [2.5, 2.5],
};

const GENERATORS: Partial<Record<MaterialCategory, (base: RGB, rand: () => number) => GeneratedTexture>> = {
  wood: buildWood,
  tile: buildTile,
  stone: buildStone,
  paint: buildPlaster,
  fabric: buildFabric,
};

/**
 * Generated PBR-ish textures for a material, or null if the category has none (metal/glass/plant
 * rely on IBL reflections and flat color, which already look right). Cached by id+color.
 */
function build(category: MaterialCategory | undefined, base: string, key: string): GeneratedTexture | null {
  if (typeof document === 'undefined') return null;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;

  const gen = category ? GENERATORS[category] : undefined;
  let result: GeneratedTexture | null = null;
  if (gen) {
    result = gen(hexToRgb(base), rng(seedFrom(key)));
    const rep = (category && REPEAT[category]) || [1, 1];
    for (const tex of [result.map, result.normalMap, result.roughnessMap]) {
      if (!tex) continue;
      tex.wrapS = tex.wrapT = RepeatWrapping;
      tex.repeat.set(rep[0], rep[1]);
      tex.anisotropy = 4;
      tex.needsUpdate = true;
    }
  }
  cache.set(key, result);
  return result;
}

export function getGeneratedTexture(def: MaterialDef): GeneratedTexture | null {
  const base = def.pbr?.baseColor ?? def.flatColor;
  return build(def.category, base, `${def.id}:${base}`);
}

/** Texture for an ad-hoc surface category + color (used by furniture parts, which have no MaterialDef). */
export function getCategoryTexture(category: MaterialCategory, baseColor: string): GeneratedTexture | null {
  return build(category, baseColor, `cat.${category}:${baseColor}`);
}
