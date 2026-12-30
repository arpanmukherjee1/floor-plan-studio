import { z } from 'zod';
import { getCatalogItem } from '../../catalog/registry';
import { addItemTo, moveItems } from '../../components/panels/itemActions';
import { itemSlots } from '../../render3d/edit/finishes';
import type { Floor, Id, PlacedItem, Transform } from '../../types/model';
import { conflicts } from './conflicts';
import { defineTool, metres, point } from './define';
import { doc, find, floorBy, fresh, materialId, project, radians, short, sourceBy } from './lookup';

const look = {
  turn: z.number().min(-360).max(720).optional().describe('Degrees clockwise on the plan. At 0 the front faces down the page (+y), at 90 left, at 180 up, at 270 right'),
  facing: point.optional().describe('Instead of turn: the point its front looks at'),
  raise: metres.optional().describe('Only to lift it from where it belongs: standing on the floor or on the furniture below, hanging on the wall or ceiling'),
  scale: z.number().min(0.05).max(50).optional(),
  sizes: z.record(z.string(), z.number()).optional().describe('Adjustable sizes from find_catalog, e.g. {"width": 2.4}'),
  materials: z.record(z.string(), z.string()).optional().describe('Part to material, e.g. {"body": "mat.fabric.velvet"}; "all" for every part'),
  name: z.string().max(60).optional(),
};

const angle = (at: [number, number], o: { turn?: number; facing?: [number, number] }): number | undefined => {
  if (o.facing) return Math.atan2(-(o.facing[0] - at[0]), o.facing[1] - at[1]);
  return o.turn === undefined ? undefined : radians(o.turn);
};

function checkedSizes(item: Pick<PlacedItem, 'source'>, sizes: Record<string, number>): Record<string, number> {
  const def = item.source.kind === 'catalog' ? getCatalogItem(item.source.catalogItemId) : undefined;
  const specs = def?.build.kind === 'parametric' ? def.build.params : [];
  return Object.fromEntries(Object.entries(sizes).map(([key, value]) => {
    const spec = specs.find((s) => s.key === key);
    if (!spec) throw new Error(`"${def?.id ?? 'This item'}" has no size "${key}".${specs.length ? ` It has: ${specs.map((s) => s.key).join(', ')}.` : ' Use scale instead.'}`);
    return [key, Math.min(spec.max ?? value, Math.max(spec.min ?? value, value))];
  }));
}

function finishes(item: PlacedItem, materials: Record<string, string>): Record<string, Id> {
  const slots = itemSlots(item, doc().customObjects);
  const out = { ...item.materialOverrides };
  for (const [part, ref] of Object.entries(materials)) {
    const hits = part === 'all' ? slots : slots.filter((s) => s.key === part || s.label.toLowerCase() === part.toLowerCase());
    if (!hits.length) throw new Error(`This item has no part "${part}". Parts: ${[...new Set(slots.map((s) => s.label))].join(', ') || 'none that take a material'}.`);
    const id = materialId(ref);
    for (const s of hits) out[s.key] = id;
  }
  return out;
}

function dress(floor: Floor, id: Id, o: { sizes?: Record<string, number>; materials?: Record<string, string>; name?: string }) {
  const item = fresh(floor).items.find((i) => i.id === id)!;
  const patch: Partial<PlacedItem> = {
    ...(o.sizes && { params: { ...item.params, ...checkedSizes(item, o.sizes) } }),
    ...(o.materials && { materialOverrides: finishes(item, o.materials) }),
    ...(o.name !== undefined && { name: o.name || undefined }),
  };
  if (Object.keys(patch).length) project().updateItem(floor.id, id, patch);
}

export const placeItems = defineTool({
  name: 'place_items',
  description:
    'Puts furniture, lamps, fittings, plants and own objects in the plan, and moves, turns, resizes, refinishes, replaces or removes what is there. `at` is the middle of the item. ' +
    'Against a wall: middle = wall centre line + half the wall thickness + half the depth. Wall lamps, pictures and mirrors go on the wall face with their front to the room. ' +
    'Returns ids and what stands in the way of something; fix those.',
  input: z.object({
    storey: z.string().optional().describe('Name or id. Default: the one on screen'),
    remove: z.array(z.string()).max(500).optional(),
    change: z.array(z.object({ id: z.string(), at: point.optional(), replaceWith: z.string().optional().describe('Another item in its place'), ...look })).max(200).optional(),
    add: z.array(z.object({ item: z.string().describe('Id from find_catalog, or an own object'), at: point, ...look })).max(200).optional(),
  }),
  run: ({ storey, remove = [], change = [], add = [] }, { floorId }) => {
    const ps = project();
    const floor = floorBy(storey, floorId);
    if (remove.length) ps.removeItems(floor.id, remove.map((r) => find(floor.items, r, 'item').id));
    const touched = new Set<Id>();
    for (const c of change) {
      const now = fresh(floor);
      const item = find(now.items, c.id, 'item');
      touched.add(item.id);
      if (c.replaceWith) ps.updateItem(floor.id, item.id, { source: sourceBy(c.replaceWith), params: undefined, materialOverrides: undefined, name: undefined });
      const t = item.transform;
      const at: [number, number] = c.at ?? [t.position.x, t.position.z];
      const to: Transform = {
        position: { x: at[0], y: c.raise ?? t.position.y, z: at[1] },
        rotationY: angle(at, c) ?? t.rotationY,
        scale: c.scale ? { x: c.scale, y: c.scale, z: c.scale } : t.scale,
      };
      if (c.at || c.raise !== undefined || c.scale || c.turn !== undefined || c.facing) moveItems(now, [{ item, to }]);
      dress(floor, item.id, c);
    }
    const added = add.map((a) => {
      const scale = a.scale ?? 1;
      const id = addItemTo(floor, sourceBy(a.item), { position: { x: a.at[0], y: a.raise ?? 0, z: a.at[1] }, rotationY: angle(a.at, a) ?? 0, scale: { x: scale, y: scale, z: scale } });
      dress(floor, id, a);
      touched.add(id);
      return `${short(id)} ${a.item}`;
    });
    const problems = conflicts(fresh(floor), touched);
    return { added, changed: change.length, removed: remove.length, ...(problems.length && { problems }) };
  },
});
