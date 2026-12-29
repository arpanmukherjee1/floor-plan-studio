import type { CatalogItemDef, MaterialCategory, MaterialDef, PlacedItem } from '../types/model';
import { findMaterial } from './materials';

/**
 * A primitive used to build furniture in 3D (and for GLTF export). Item-local coords:
 * origin at footprint center on the floor, +Y up. Width (x) = footprint w, depth (z) = d.
 *
 * The vocabulary is deliberately small but expressive: boxes (optionally rounded), cylinders
 * (optionally truncated cones via `r2`), and spheres — each with optional local rotation/scale
 * and per-part roughness/metalness. That's enough to compose detailed, "GLB-grade" furniture
 * (turned legs, plush rolled-arm sofas, conical lamp shades, layered foliage) fully offline.
 */
export interface Prim {
  geo: 'box' | 'cyl' | 'sphere';
  size: [number, number, number]; // box: w,h,d · cyl: rBottom,height,_ · sphere: r,_,_
  pos: [number, number, number];
  color: string;
  /** Box only: rounded-edge radius (live render; GLB export treats it as a box). */
  radius?: number;
  /** Cylinder only: top radius for a truncated cone (defaults to the bottom radius). */
  r2?: number;
  /** Local euler rotation (radians) and scale, applied around the part's own origin. */
  rot?: [number, number, number];
  scale?: [number, number, number];
  /** Self-illumination (lamp shades). Live render only. */
  emissiveIntensity?: number;
  /** Per-part PBR overrides (fabric matte, metal shiny, wood, gloss). */
  rough?: number;
  metal?: number;
  /** Optional procedural surface texture (e.g. fabric weave on upholstery). */
  tex?: MaterialCategory;
}

interface Extra {
  radius?: number;
  r2?: number;
  rot?: [number, number, number];
  scale?: [number, number, number];
  emissiveIntensity?: number;
  rough?: number;
  metal?: number;
  tex?: MaterialCategory;
}

// Material presets (roughness/metalness)
const M_METAL: Extra = { rough: 0.4, metal: 0.85 };
const M_WOOD: Extra = { rough: 0.55, metal: 0 };
const M_FABRIC: Extra = { rough: 0.95, metal: 0, tex: 'fabric' };

// Common part colors
const WOOD = '#6b4a2f';
const WOOD_DK = '#5a3f29';
const METAL_DK = '#43464b';
const BRASS = '#c2a04e';

function shade(hex: string, f: number): string {
  const c = hex.replace('#', '');
  if (c.length !== 6) return hex;
  const n = parseInt(c, 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) * f);
  const g = clamp(((n >> 8) & 255) * f);
  const b = clamp((n & 255) * f);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const box = (size: [number, number, number], pos: [number, number, number], color: string, extra: Extra = {}): Prim => ({
  geo: 'box',
  size,
  pos,
  color,
  ...extra,
});

/** Rounded-edge box for soft/upholstered parts (cushions, mattresses, tabletops). */
const rbox = (
  size: [number, number, number],
  pos: [number, number, number],
  color: string,
  radius = 0.05,
  extra: Extra = {},
): Prim => ({ geo: 'box', size, pos, color, radius, ...extra });

/** Cylinder / truncated cone (set extra.r2 for a taper). */
const cyl = (rBottom: number, height: number, pos: [number, number, number], color: string, extra: Extra = {}): Prim => ({
  geo: 'cyl',
  size: [rBottom, height, rBottom],
  pos,
  color,
  ...extra,
});

const sph = (r: number, pos: [number, number, number], color: string, extra: Extra = {}): Prim => ({
  geo: 'sphere',
  size: [r, 0, 0],
  pos,
  color,
  ...extra,
});

/** Four turned/tapered legs at the corners. */
function legs4(w: number, d: number, h: number, color = WOOD_DK, inset = 0.07, botR = 0.03, topR = 0.022): Prim[] {
  const lx = w / 2 - inset;
  const lz = d / 2 - inset;
  const out: Prim[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) out.push(cyl(botR, h, [sx * lx, h / 2, sz * lz], color, { r2: topR, ...M_WOOD }));
  return out;
}

/** Effective footprint, honoring parametric width/depth overrides. */
export function itemDims(def: CatalogItemDef, item: PlacedItem): { w: number; d: number } {
  const p = item.params ?? {};
  const w = typeof p.width === 'number' ? p.width : def.build.footprint.w;
  const d = typeof p.depth === 'number' ? p.depth : def.build.footprint.d;
  return { w, d };
}

function tableLike(w: number, d: number, topH: number, base: string, legColor: string): Prim[] {
  const prims = [rbox([w, 0.04, d], [0, topH - 0.02, 0], base, 0.012, { rough: 0.45 })]; // beveled top
  const legH = topH - 0.04;
  const inset = 0.1;
  const lx = w / 2 - inset;
  const lz = d / 2 - inset;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) prims.push(cyl(0.03, legH, [sx * lx, legH / 2, sz * lz], legColor, { r2: 0.02, ...M_WOOD }));
  return prims;
}

function chairLike(w: number, d: number, base: string): Prim[] {
  const seatH = 0.45;
  const legColor = shade(base, 0.5);
  const lx = w / 2 - 0.05;
  const lz = d / 2 - 0.05;
  const prims: Prim[] = [
    rbox([w, 0.08, d], [0, seatH, 0], base, 0.03, M_FABRIC), // seat
    rbox([w - 0.04, 0.46, 0.06], [0, seatH + 0.27, -d / 2 + 0.05], base, 0.03, { ...M_FABRIC, rot: [-0.09, 0, 0] }), // reclined back
  ];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) prims.push(cyl(0.026, seatH, [sx * lx, seatH / 2, sz * lz], legColor, { r2: 0.018, ...M_WOOD }));
  return prims;
}

function sofaLike(w: number, d: number, base: string): Prim[] {
  const feetH = 0.09;
  const baseH = 0.28;
  const baseTop = feetH + baseH;
  const armW = Math.min(0.22, w * 0.16);
  const armH = 0.52;
  const prims: Prim[] = [];
  // tapered wooden feet
  const fx = w / 2 - 0.12;
  const fz = d / 2 - 0.12;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) prims.push(cyl(0.045, feetH, [sx * fx, feetH / 2, sz * fz], WOOD_DK, { r2: 0.028, ...M_WOOD }));
  // plush base
  prims.push(rbox([w, baseH, d], [0, feetH + baseH / 2, 0], base, 0.09, M_FABRIC));
  // rolled arms
  prims.push(rbox([armW, armH, d], [-w / 2 + armW / 2, feetH + armH / 2, 0], shade(base, 0.95), 0.1, M_FABRIC));
  prims.push(rbox([armW, armH, d], [w / 2 - armW / 2, feetH + armH / 2, 0], shade(base, 0.95), 0.1, M_FABRIC));
  // backrest
  const backH = 0.56;
  prims.push(rbox([w - 2 * armW + 0.06, backH, 0.2], [0, feetH + 0.1 + backH / 2, -d / 2 + 0.12], shade(base, 1.02), 0.11, M_FABRIC));
  // cushions, one seat + one back per ~0.82m of inner width
  const inner = Math.max(0.4, w - 2 * armW - 0.05);
  const n = Math.max(1, Math.round(inner / 0.82));
  const cw = inner / n;
  for (let i = 0; i < n; i++) {
    const x = -inner / 2 + cw * (i + 0.5);
    prims.push(rbox([cw - 0.05, 0.2, d - 0.32], [x, baseTop + 0.02, 0.06], shade(base, 1.08), 0.09, M_FABRIC)); // seat
    prims.push(
      rbox([cw - 0.06, 0.36, 0.16], [x, baseTop + 0.16, -d / 2 + 0.22], shade(base, 1.12), 0.1, { ...M_FABRIC, rot: [-0.12, 0, 0] }), // back
    );
  }
  return prims;
}

/** Build the 3D primitives for a placed item. */
export function buildItemPrims(def: CatalogItemDef, item: PlacedItem, materials: MaterialDef[]): Prim[] {
  const { w, d } = itemDims(def, item);
  const base = findMaterial(materials, item.materialOverrides?.body ?? def.defaultMaterials?.body)?.flatColor ?? '#9aa3ad';
  const metal = '#9aa0a6';

  switch (def.id) {
    case 'sofa.3seat':
    case 'sofa.2seat':
    case 'armchair':
      return sofaLike(w, d, base);
    case 'ottoman':
      return [...legs4(w, d, 0.08, WOOD_DK, 0.09), rbox([w, 0.32, d], [0, 0.08 + 0.16, 0], base, 0.08, M_FABRIC)];

    case 'dining.table':
    case 'coffee.table':
    case 'side.table':
    case 'console.table':
    case 'patio.table':
    case 'desk':
      return tableLike(w, d, def.id === 'coffee.table' || def.id === 'side.table' ? 0.42 : 0.74, base, WOOD);

    case 'dining.chair':
    case 'office.chair':
    case 'patio.chair':
      return chairLike(w, d, base);

    case 'bed.double':
    case 'bed.single':
      return [
        ...legs4(w, d, 0.12, WOOD_DK, 0.09),
        box([w, 0.16, d], [0, 0.2, 0], '#6f5d49', { rough: 0.6 }), // frame
        rbox([w - 0.06, 0.2, d - 0.06], [0, 0.4, 0.03], base, 0.07, M_FABRIC), // mattress
        rbox([w, 0.64, 0.1], [0, 0.55, -d / 2 + 0.05], shade(base, 0.8), 0.06, M_FABRIC), // headboard
        rbox([w - 0.14, 0.12, d * 0.55], [0, 0.52, d * 0.2], '#eef0ee', 0.06, M_FABRIC), // duvet
        rbox([w * 0.4, 0.13, 0.34], [-w * 0.22, 0.57, -d / 2 + 0.36], '#fbfbf7', 0.07, M_FABRIC), // pillow L
        rbox([w * 0.4, 0.13, 0.34], [w * 0.22, 0.57, -d / 2 + 0.36], '#fbfbf7', 0.07, M_FABRIC), // pillow R
      ];
    case 'nightstand': {
      const legH = 0.12;
      const bodyH = 0.4;
      return [
        ...legs4(w, d, legH, WOOD_DK, 0.06),
        rbox([w, bodyH, d], [0, legH + bodyH / 2, 0], base, 0.03, M_WOOD),
        rbox([w * 0.84, bodyH * 0.42, 0.02], [0, legH + bodyH * 0.62, d / 2], shade(base, 0.9), 0.01, M_WOOD), // drawer front
        cyl(0.013, 0.05, [0, legH + bodyH * 0.62, d / 2 + 0.02], BRASS, { r2: 0.013, rot: [Math.PI / 2, 0, 0], ...M_METAL }), // knob
      ];
    }
    case 'dresser': {
      const legH = 0.1;
      const bodyH = 0.7;
      const prims = [...legs4(w, d, legH, WOOD_DK, 0.07), rbox([w, bodyH, d], [0, legH + bodyH / 2, 0], base, 0.03, M_WOOD)];
      for (const f of [0.24, 0.52, 0.8])
        prims.push(rbox([w * 0.86, bodyH * 0.24, 0.02], [0, legH + bodyH * f, d / 2], shade(base, 0.92), 0.01, M_WOOD));
      return prims;
    }
    case 'bookshelf': {
      const h = 1.8;
      const prims = [
        box([w, h, 0.03], [0, h / 2, -d / 2 + 0.015], base, M_WOOD),
        box([0.04, h, d], [-w / 2 + 0.02, h / 2, 0], base, M_WOOD),
        box([0.04, h, d], [w / 2 - 0.02, h / 2, 0], base, M_WOOD),
      ];
      for (const y of [0.05, 0.6, 1.15, 1.72]) prims.push(box([w, 0.03, d], [0, y, 0], shade(base, 0.9), M_WOOD));
      return prims;
    }

    case 'wardrobe': {
      const legH = 0.08;
      const bodyH = 1.94;
      const cy = legH + bodyH / 2;
      return [
        ...legs4(w, d, legH, WOOD_DK, 0.08),
        rbox([w, bodyH, d], [0, cy, 0], base, 0.02, M_WOOD),
        box([0.015, bodyH * 0.94, 0.012], [0, cy, d / 2], shade(base, 0.7)), // center seam
        cyl(0.012, 0.2, [-0.035, cy, d / 2 + 0.012], BRASS, { r2: 0.012, ...M_METAL }), // handle L
        cyl(0.012, 0.2, [0.035, cy, d / 2 + 0.012], BRASS, { r2: 0.012, ...M_METAL }), // handle R
      ];
    }
    case 'fridge':
      return [
        rbox([w, 1.7, d], [0, 0.85, 0], base, 0.03, { rough: 0.3, metal: 0.55 }),
        box([w, 0.02, d + 0.002], [0, 1.05, 0], shade(base, 0.7)), // freezer seam
        box([0.04, 0.5, 0.04], [w / 2 - 0.1, 1.28, d / 2], shade(base, 0.55), M_METAL), // handle upper
        box([0.04, 0.42, 0.04], [w / 2 - 0.1, 0.55, d / 2], shade(base, 0.55), M_METAL), // handle lower
      ];
    case 'tv.unit': {
      const legH = 0.08;
      const bodyH = 0.42;
      return [
        ...legs4(w, d, legH, WOOD_DK, 0.08),
        rbox([w, bodyH, d], [0, legH + bodyH / 2, 0], base, 0.025, M_WOOD),
        rbox([w * 0.46, bodyH * 0.6, 0.02], [-w * 0.24, legH + bodyH * 0.5, d / 2], shade(base, 0.92), 0.01, M_WOOD),
        rbox([w * 0.46, bodyH * 0.6, 0.02], [w * 0.24, legH + bodyH * 0.5, d / 2], shade(base, 0.92), 0.01, M_WOOD),
      ];
    }
    case 'kitchen.counter':
    case 'kitchen.island':
    case 'cabinet':
    case 'dishwasher':
    case 'filing.cabinet': {
      const h = def.id === 'filing.cabinet' ? 0.7 : def.id === 'cabinet' ? 0.85 : 0.9;
      const prims = [rbox([w, h, d], [0, h / 2, 0], base, 0.02, M_WOOD)];
      if (def.id === 'kitchen.counter' || def.id === 'kitchen.island')
        prims.push(rbox([w + 0.03, 0.04, d + 0.03], [0, h + 0.02, 0], shade(base, 0.7), 0.01, { rough: 0.3 })); // stone top
      return prims;
    }
    case 'stove':
      return [
        rbox([w, 0.88, d], [0, 0.44, 0], base, 0.02, { rough: 0.4, metal: 0.5 }),
        box([w - 0.04, 0.04, d - 0.04], [0, 0.9, 0], shade(base, 0.4), { rough: 0.3, metal: 0.4 }),
        cyl(w * 0.16, 0.012, [-w * 0.18, 0.92, d * 0.05], '#2a2d31', { r2: w * 0.16 }), // burner
        cyl(w * 0.16, 0.012, [w * 0.18, 0.92, d * 0.05], '#2a2d31', { r2: w * 0.16 }),
      ];

    case 'toilet':
      return [
        rbox([w * 0.8, 0.4, d * 0.62], [0, 0.2, d * 0.16], base, 0.07), // bowl base
        rbox([w * 0.78, 0.06, d * 0.6], [0, 0.42, d * 0.16], shade(base, 0.95), 0.05), // seat
        rbox([w, 0.5, 0.16], [0, 0.6, -d / 2 + 0.08], base, 0.04), // cistern
      ];
    case 'sink':
      return [rbox([w, 0.85, d], [0, 0.425, 0], base, 0.03, M_WOOD), rbox([w * 0.7, 0.06, d * 0.7], [0, 0.86, 0], '#eceae6', 0.03, { rough: 0.2 })];
    case 'bathtub':
      return [rbox([w, 0.55, d], [0, 0.275, 0], base, 0.08), rbox([w - 0.2, 0.4, d - 0.2], [0, 0.42, 0], '#ffffff', 0.1)];
    case 'shower':
      return [box([0.04, 2.0, d], [-w / 2, 1, 0], metal, M_METAL), box([w, 2.0, 0.04], [0, 1, -d / 2], metal, M_METAL), rbox([w, 0.05, d], [0, 0.025, 0], base, 0.02)];

    case 'floor.lamp':
      return [
        cyl(0.16, 0.025, [0, 0.0125, 0], METAL_DK, { r2: 0.16, ...M_METAL }), // base plate
        cyl(0.06, 0.05, [0, 0.05, 0], METAL_DK, { r2: 0.05, ...M_METAL }), // hub
        cyl(0.016, 1.45, [0, 0.76, 0], '#52555a', { r2: 0.016, ...M_METAL }), // pole
        cyl(0.23, 0.28, [0, 1.56, 0], '#f7ead0', { r2: 0.17, emissiveIntensity: 1.3 }), // conical shade
      ];
    case 'pendant.light':
      return [
        cyl(0.006, 0.55, [0, 2.42, 0], '#52555a', { r2: 0.006, ...M_METAL }), // cord
        cyl(0.21, 0.2, [0, 2.05, 0], '#f7ead0', { r2: 0.05, emissiveIntensity: 1.5 }), // cone shade
      ];

    case 'planter':
      return [
        cyl(w * 0.42, 0.5, [0, 0.25, 0], base, { r2: w * 0.48, rough: 0.7 }),
        sph(w * 0.4, [0, 0.62, 0], '#4b7f52', { scale: [1, 0.8, 1], rough: 0.85 }),
        sph(w * 0.3, [w * 0.2, 0.75, 0], '#56904f', { scale: [1, 0.8, 1], rough: 0.85 }),
      ];

    case 'plant': {
      const fr = Math.max(w, d);
      const greens = ['#3f7a45', '#4b8a50', '#356b3d', '#56a05a', '#447a48', '#5fa85a'];
      const prims: Prim[] = [
        cyl(w * 0.2, 0.34, [0, 0.17, 0], '#9a6b45', { r2: w * 0.27, rough: 0.7 }), // tapered pot
        cyl(w * 0.27, 0.03, [0, 0.345, 0], '#7d5638', { r2: w * 0.27, rough: 0.7 }), // rim
      ];
      // Tightly overlapping blobs read as one full, bushy plant rather than separate balls.
      const blobs: [number, number, number, number][] = [
        [0, 0.72, 0, 0.46],
        [fr * 0.2, 0.64, fr * 0.05, 0.3],
        [-fr * 0.2, 0.66, -fr * 0.06, 0.3],
        [fr * 0.06, 0.62, fr * 0.2, 0.28],
        [-fr * 0.08, 0.6, -fr * 0.2, 0.28],
        [fr * 0.17, 0.86, -fr * 0.05, 0.3],
        [-fr * 0.16, 0.88, fr * 0.06, 0.3],
        [0, 1.0, 0, 0.3],
        [fr * 0.03, 0.8, -fr * 0.17, 0.26],
        [-fr * 0.05, 0.82, fr * 0.16, 0.26],
      ];
      blobs.forEach(([x, y, z, r], i) => prims.push(sph(fr * r, [x, y, z], greens[i % greens.length], { scale: [1, 0.92, 1], rough: 0.85 })));
      return prims;
    }
    case 'rug':
      return [rbox([w, 0.02, d], [0, 0.011, 0], base, 0.008, M_FABRIC)];
    case 'floor.mirror':
      return [
        rbox([w + 0.06, 1.66, Math.max(d, 0.05) + 0.02], [0, 0.83, 0], WOOD, 0.02, M_WOOD), // frame
        box([w, 1.56, Math.max(d, 0.05)], [0, 0.83, 0.012], '#cfe0ea', { rough: 0.05, metal: 0.3 }), // glass
      ];

    case 'column':
      return [cyl(Math.min(w, d) / 2, 2.6, [0, 1.3, 0], base, { r2: Math.min(w, d) / 2 })];
    case 'railing':
      return [
        cyl(0.02, w, [0, 1.0, 0], metal, { r2: 0.02, rot: [0, 0, Math.PI / 2], ...M_METAL }), // top rail
        cyl(0.018, 1.0, [-w / 2 + 0.02, 0.5, 0], metal, { r2: 0.018, ...M_METAL }),
        cyl(0.018, 1.0, [w / 2 - 0.02, 0.5, 0], metal, { r2: 0.018, ...M_METAL }),
        cyl(0.018, 1.0, [0, 0.5, 0], metal, { r2: 0.018, ...M_METAL }),
      ];
    case 'stairs': {
      const n = Math.max(6, Math.round(d / 0.25));
      const rise = 2.6 / n;
      const run = d / n;
      const prims: Prim[] = [];
      for (let i = 0; i < n; i++) {
        const h = rise * (i + 1);
        prims.push(box([w, h, run], [0, h / 2, -d / 2 + run * (i + 0.5)], i % 2 ? shade(base, 0.85) : base, M_WOOD));
      }
      return prims;
    }

    default: {
      const h = 0.8;
      return [rbox([w, h, d], [0, h / 2, 0], base, 0.02)];
    }
  }
}
