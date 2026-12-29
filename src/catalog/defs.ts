import type { CatalogCategory, CatalogItemDef, ParamSpec } from '../types/model';

const len = (key: string, label: string, def: number, min: number, max: number, step = 0.05): ParamSpec => ({
  key,
  label,
  type: 'number',
  default: def,
  min,
  max,
  step,
  unit: 'length',
});

interface Opts {
  materials?: string[];
  params?: ParamSpec[];
}

function item(
  id: string,
  category: CatalogCategory,
  name: string,
  w: number,
  d: number,
  opts: Opts = {},
): CatalogItemDef {
  return {
    id,
    category,
    name,
    build: { kind: 'parametric', builderId: id, params: opts.params ?? [], footprint: { w, d } },
    defaultMaterials: opts.materials ? { body: opts.materials[0] } : undefined,
  };
}

/** Built-in catalog across all categories. Many items expose parametric size controls. */
export const CATALOG: CatalogItemDef[] = [
  // seating
  item('sofa.3seat', 'seating', '3-Seat Sofa', 2.1, 0.9, {
    materials: ['mat.fabric.gray'],
    params: [len('width', 'Width', 2.1, 1.6, 2.8), len('depth', 'Depth', 0.9, 0.8, 1.05)],
  }),
  item('sofa.2seat', 'seating', '2-Seat Sofa', 1.5, 0.9, { materials: ['mat.fabric.blue'], params: [len('width', 'Width', 1.5, 1.2, 1.9)] }),
  item('armchair', 'seating', 'Armchair', 0.85, 0.85, { materials: ['mat.fabric.blue'] }),
  item('ottoman', 'seating', 'Ottoman', 0.6, 0.6, { materials: ['mat.fabric.cream'] }),
  // tables
  item('coffee.table', 'tables', 'Coffee Table', 1.1, 0.6, { materials: ['mat.wood.walnut'], params: [len('width', 'Width', 1.1, 0.7, 1.6)] }),
  item('side.table', 'tables', 'Side Table', 0.5, 0.5, { materials: ['mat.wood.walnut'] }),
  item('console.table', 'tables', 'Console Table', 1.2, 0.4, { materials: ['mat.wood.oak'] }),
  // dining
  item('dining.table', 'dining', 'Dining Table', 1.6, 0.9, {
    materials: ['mat.wood.oak'],
    params: [len('width', 'Width', 1.6, 1.0, 2.6), len('depth', 'Depth', 0.9, 0.8, 1.1)],
  }),
  item('dining.chair', 'dining', 'Dining Chair', 0.45, 0.5, { materials: ['mat.wood.walnut'] }),
  // beds
  item('bed.double', 'beds', 'Double Bed', 1.6, 2.05, { materials: ['mat.fabric.cream'] }),
  item('bed.single', 'beds', 'Single Bed', 1.0, 2.0, { materials: ['mat.fabric.cream'] }),
  item('nightstand', 'beds', 'Nightstand', 0.45, 0.4, { materials: ['mat.wood.maple'] }),
  // storage
  item('wardrobe', 'storage', 'Wardrobe', 1.2, 0.6, { materials: ['mat.wood.maple'], params: [len('width', 'Width', 1.2, 0.8, 2.4)] }),
  item('tv.unit', 'storage', 'TV Unit', 1.6, 0.4, { materials: ['mat.metal.black'] }),
  item('bookshelf', 'storage', 'Bookshelf', 0.9, 0.32, { materials: ['mat.wood.walnut'] }),
  item('dresser', 'storage', 'Dresser', 1.1, 0.5, { materials: ['mat.wood.maple'] }),
  // kitchen
  item('kitchen.counter', 'kitchen', 'Counter', 1.2, 0.6, { materials: ['mat.stone.marble'], params: [len('width', 'Width', 1.2, 0.6, 3.0)] }),
  item('kitchen.island', 'kitchen', 'Island', 1.8, 0.9, { materials: ['mat.stone.marble'] }),
  item('cabinet', 'kitchen', 'Cabinet', 0.6, 0.6, { materials: ['mat.wood.maple'] }),
  // appliances
  item('fridge', 'appliances', 'Refrigerator', 0.7, 0.7, { materials: ['mat.metal.steel'] }),
  item('stove', 'appliances', 'Stove', 0.6, 0.6, { materials: ['mat.metal.steel'] }),
  item('dishwasher', 'appliances', 'Dishwasher', 0.6, 0.6, { materials: ['mat.metal.steel'] }),
  // bathroom
  item('toilet', 'bathroom', 'Toilet', 0.4, 0.7, { materials: ['mat.tile.white'] }),
  item('sink', 'bathroom', 'Sink', 0.55, 0.45, { materials: ['mat.tile.white'] }),
  item('bathtub', 'bathroom', 'Bathtub', 1.7, 0.75, { materials: ['mat.tile.white'] }),
  item('shower', 'bathroom', 'Shower', 0.9, 0.9, { materials: ['mat.glass.clear'] }),
  // office
  item('desk', 'office', 'Desk', 1.4, 0.7, { materials: ['mat.wood.maple'], params: [len('width', 'Width', 1.4, 1.0, 2.0)] }),
  item('office.chair', 'office', 'Office Chair', 0.6, 0.6, { materials: ['mat.fabric.charcoal'] }),
  item('filing.cabinet', 'office', 'Filing Cabinet', 0.45, 0.6, { materials: ['mat.metal.black'] }),
  // lighting
  item('floor.lamp', 'lighting', 'Floor Lamp', 0.4, 0.4, { materials: ['mat.metal.brass'] }),
  item('pendant.light', 'lighting', 'Pendant Light', 0.35, 0.35, { materials: ['mat.metal.brass'] }),
  // outdoor
  item('patio.table', 'outdoor', 'Patio Table', 1.0, 1.0, { materials: ['mat.metal.steel'] }),
  item('patio.chair', 'outdoor', 'Patio Chair', 0.55, 0.55, { materials: ['mat.metal.steel'] }),
  item('planter', 'outdoor', 'Planter', 0.8, 0.4, { materials: ['mat.plant.green'] }),
  // decor
  item('plant', 'decor', 'Potted Plant', 0.5, 0.5, { materials: ['mat.plant.green'] }),
  item('rug', 'decor', 'Rug', 2.0, 1.4, { materials: ['mat.fabric.blue'], params: [len('width', 'Width', 2.0, 1.0, 3.0), len('depth', 'Depth', 1.4, 0.8, 2.4)] }),
  item('floor.mirror', 'decor', 'Floor Mirror', 0.6, 0.1, { materials: ['mat.glass.clear'] }),
  // structural
  item('column', 'structural', 'Column', 0.4, 0.4, { materials: ['mat.stone.concrete'] }),
  item('stairs', 'structural', 'Stairs', 1.0, 2.4, { materials: ['mat.wood.oak'] }),
  item('railing', 'structural', 'Railing', 1.2, 0.08, { materials: ['mat.metal.steel'] }),
];
