import { describe, expect, it } from 'vitest';
import { Box3 } from 'three';
import { mountLift } from '../objects/bounds';
import { PRESETS } from '../objects/model/partFactory';
import type { CustomObject, Floor, PlacedItem } from '../types/model';
import { buildParts, hasBuilder } from './builders/buildParts';
import { CATALOG } from './defs';
import { findMaterial } from './materials';
import { itemElevation, ridersOf } from './placement';

const MODEL_FILES = Object.keys(import.meta.glob('../../public/assets/models/*/*.gltf', { query: '?url' }));

/** Ids found in projects saved before the catalog was rebuilt. */
const LEGACY_IDS =
  'sofa.3seat sofa.2seat armchair ottoman coffee.table side.table console.table dining.table dining.chair bed.double bed.single nightstand wardrobe tv.unit bookshelf dresser kitchen.counter kitchen.island cabinet fridge stove dishwasher toilet sink bathtub shower desk office.chair filing.cabinet floor.lamp pendant.light patio.table patio.chair planter plant rug floor.mirror column stairs railing'.split(' ');

describe('catalog', () => {
  it('keeps every id saved projects may use, once', () => {
    const ids = CATALOG.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of LEGACY_IDS) expect(ids).toContain(id);
  });

  it.each(CATALOG.map((d) => [d.id, d] as const))('%s has a source and known materials', (_, def) => {
    if (def.model) expect(MODEL_FILES).toContain(`../../public/assets/models/${def.model.model}/${def.model.model}.gltf`);
    else expect(!!def.planted || (def.build.kind === 'parametric' && hasBuilder(def.build.builderId))).toBe(true);
    for (const p of def.planted ?? []) expect(MODEL_FILES).toContain(`../../public/assets/models/${p.model}/${p.model}.gltf`);
    for (const id of Object.values(def.defaultMaterials ?? {})) expect(findMaterial([], id), id).toBeDefined();
    for (const rule of def.modelSlots ?? []) if (rule.use) expect(findMaterial([], rule.use), rule.use).toBeDefined();
  });

  it.each(CATALOG.filter((d) => d.build.kind === 'parametric' && hasBuilder(d.build.builderId)).map((d) => [d.id, d] as const))('%s fills its footprint with valid geometry', (_, def) => {
    const box = new Box3();
    for (const [slot, g] of buildParts(def)) {
      expect(def.defaultMaterials?.[slot] ?? findMaterial([], slot), `slot ${slot}`).toBeDefined();
      expect(g.attributes.uv.count).toBe(g.attributes.position.count);
      for (const name of ['position', 'normal', 'uv']) expect(g.attributes[name].array.every(Number.isFinite), `${slot} ${name}`).toBe(true);
      g.computeBoundingBox();
      box.union(g.boundingBox!);
    }
    const { w, d } = def.build.footprint;
    const slack = 0.13;
    expect(Math.max(-box.min.x, box.max.x)).toBeLessThan(w / 2 + slack);
    expect(Math.max(-box.min.z, box.max.z)).toBeLessThan(d / 2 + slack);
    if (def.mount !== 'wall' && def.mount !== 'ceiling') expect(box.min.y).toBeGreaterThan(-0.02);
  });
});

const place = (id: string, x: number, z: number, y = 0, rotationY = 0): PlacedItem => ({
  id: `${id}-${x}`,
  source: { kind: 'catalog', catalogItemId: id },
  transform: { position: { x, y, z }, rotationY, scale: { x: 1, y: 1, z: 1 } },
});
const floorWith = (items: PlacedItem[], height = 2.7): Pick<Floor, 'elevation' | 'height' | 'items'> => ({ elevation: 3, height, items });

describe('itemElevation', () => {
  it('sets small things on the furniture below them', () => {
    const desk = place('desk', 0, 0, 0, Math.PI / 2);
    expect(itemElevation(place('laptop', 0.1, 0.5), floorWith([desk]), [])).toBeCloseTo(3.74);
    expect(itemElevation(place('laptop', 0.5, 0.1), floorWith([desk]), [])).toBe(3); // beside the turned desk
    expect(itemElevation(place('laptop', 0.1, 0.5, 1.2), floorWith([desk]), [])).toBeCloseTo(4.2);
  });
  it('hangs ceiling lamps from the room they are in', () => {
    expect(itemElevation(place('pendant.light', 0, 0), floorWith([], 3), [])).toBeCloseTo(3.3);
  });
  it('knows where custom objects belong', () => {
    const custom = (id: string, x: number): PlacedItem => ({ ...place(id, x, 0), source: { kind: 'custom', customObjectId: id } });
    const box = (id: string, mount: CustomObject['mount'], y: number): CustomObject => ({
      id, name: id, mount, parts: [{ ...PRESETS[0].make('m'), size: { x: 0.4, y: 0.4, z: 0.4 }, position: { x: 0, y, z: 0 } }],
    });
    const objects = [box('table', 'floor', 0.5), box('vase', 'surface', 0.2), box('pendant', 'ceiling', 0.2)];
    const floor = floorWith([custom('table', 0)], 3);
    expect(itemElevation(custom('vase', 0.1), floor, objects)).toBeCloseTo(3.7);
    expect(itemElevation(custom('vase', 0.5), floor, objects)).toBe(3);
    const [table, onIt, beside] = [custom('table', 0), custom('vase', 0.1), custom('vase', 0.5)];
    expect(ridersOf(table, [table, onIt, beside], objects)).toEqual([onIt]);
    // the top of the lamp touches the ceiling of a 3 m room
    expect(itemElevation(custom('pendant', 0), floor, objects) + mountLift(objects[2]) + 0.4).toBeCloseTo(6);
  });
});
