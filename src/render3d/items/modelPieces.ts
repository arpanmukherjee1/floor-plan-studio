import { BufferAttribute, BufferGeometry, Vector3, type Matrix4 } from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import type { ModelSlotRule } from '../../catalog/defs/types';
import type { Pixels } from './imagePixels';

/** Cuts a one-mesh scan into its material slots (see ModelSlotRule). Pieces are non-indexed. */
export function splitGeometry(
  source: BufferGeometry,
  rules: ModelSlotRule[],
  toMetres: Matrix4,
  colours: Pixels | null,
): { rule: ModelSlotRule | null; geometry: BufferGeometry }[] {
  const byColour = usesColour(rules);
  // colour borders cut through the scan's big triangles, so make those small first
  const geometry = byColour ? refine(source, toMetres) : source;
  const heights = pieceHeights(geometry, toMetres);
  const index = geometry.index!;
  const uv = geometry.attributes.uv;
  const triangles = new Map<ModelSlotRule | null, number[]>();
  for (let t = 0; t < index.count; t += 3) {
    const [low, high] = heights[t / 3];
    const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const colour = () => colours!.at((uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3, (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3);
    const brightness = () => {
      const [r, g, bl] = colour();
      return (0.3 * r + 0.59 * g + 0.11 * bl) / 255;
    };
    const vividness = () => {
      const rgb = colour();
      return 1 - Math.min(...rgb) / Math.max(1, ...rgb);
    };
    const rule =
      rules.find(
        (r) =>
          (r.below === undefined || high < r.below) &&
          (r.above === undefined || low > r.above) &&
          (r.lighter === undefined || brightness() > r.lighter) &&
          (r.darker === undefined || brightness() < r.darker) &&
          (r.vivid === undefined || vividness() > r.vivid),
      ) ?? null;
    let list = triangles.get(rule);
    if (!list) triangles.set(rule, (list = []));
    list.push(a, b, c);
  }
  return [...triangles].map(([rule, list]) => ({ rule, geometry: pick(geometry, list) }));
}

export const usesColour = (rules: ModelSlotRule[]): boolean =>
  rules.some((r) => r.lighter !== undefined || r.darker !== undefined || r.vivid !== undefined);

function refine(geometry: BufferGeometry, toMetres: Matrix4): BufferGeometry {
  const fine = new TessellateModifier(0.012, 7).modify(geometry.clone().applyMatrix4(toMetres));
  fine.setIndex(Array.from({ length: fine.attributes.position.count }, (_, i) => i));
  return fine.applyMatrix4(toMetres.clone().invert());
}

function pick(from: BufferGeometry, vertices: number[]): BufferGeometry {
  const g = new BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const src = from.attributes[name];
    if (!src) continue;
    const out = new Float32Array(vertices.length * src.itemSize);
    vertices.forEach((v, i) => {
      for (let c = 0; c < src.itemSize; c++) out[i * src.itemSize + c] = src.getComponent(v, c);
    });
    g.setAttribute(name, new BufferAttribute(out, src.itemSize));
  }
  return g;
}

/** For each triangle, the [lowest, highest] point of the connected piece it belongs to. */
function pieceHeights(geometry: BufferGeometry, toMetres: Matrix4): [number, number][] {
  const pos = geometry.attributes.position;
  const index = geometry.index!;
  const parent = Array.from({ length: pos.count }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  // seams duplicate vertices: join those at the same spot first
  const p = new Vector3();
  const spots = new Map<string, number>();
  const y = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(toMetres);
    y[i] = p.y;
    const key = `${Math.round(p.x * 5000)},${Math.round(p.y * 5000)},${Math.round(p.z * 5000)}`;
    const twin = spots.get(key);
    if (twin === undefined) spots.set(key, i);
    else parent[find(i)] = find(twin);
  }
  for (let t = 0; t < index.count; t += 3) {
    parent[find(index.getX(t))] = find(index.getX(t + 1));
    parent[find(index.getX(t + 2))] = find(index.getX(t + 1));
  }
  const range = new Map<number, [number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const root = find(i);
    const r = range.get(root);
    if (!r) range.set(root, [y[i], y[i]]);
    else {
      r[0] = Math.min(r[0], y[i]);
      r[1] = Math.max(r[1], y[i]);
    }
  }
  return Array.from({ length: index.count / 3 }, (_, t) => range.get(find(index.getX(t * 3)))!);
}
