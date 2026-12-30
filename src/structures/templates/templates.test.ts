import { describe, expect, it } from 'vitest';
import { getCatalogItem } from '../../catalog/registry';
import { findMaterial } from '../../catalog/materials';
import { pointInPolygon } from '../../geometry/roomFaces';
import { createShowHome } from '../../sample/showHome';
import { useProjectStore } from '../../state/projectStore';
import { projectSchema } from '../../validation/projectSchema';
import { addLayout, projectFrom } from '../place';
import { buildTemplate, completeParams, findTemplate, TEMPLATES } from './index';

const smallest = (fields: (typeof TEMPLATES)[number]['fields']) => Object.fromEntries(fields.map((f) => [f.key, 'min' in f ? f.min : f.type === 'toggle' ? true : f.default]));
const largest = (fields: (typeof TEMPLATES)[number]['fields']) => Object.fromEntries(fields.map((f) => [f.key, 'max' in f ? f.max : f.type === 'toggle' ? true : f.default]));

describe.each(TEMPLATES.map((t) => [t.id, t] as const))('%s', (_, t) => {
  it.each([['usual', {}], ['smallest', smallest(t.fields)], ['largest', largest(t.fields)]])('makes a valid project at its %s size', (size, params) => {
    const layout = buildTemplate(t, params);
    const p = projectFrom(layout, t.name);
    const parsed = projectSchema.safeParse(p);
    expect(parsed.error?.issues.slice(0, 3)).toBeUndefined();
    const materials = new Set<string>([...p.site.zones.map((z) => z.materialId), p.site.facadeMaterialId, p.site.roof.materialId]);
    p.building.floors.forEach((f, i) => {
      // every room the template names is really enclosed, unless a small size left no space for it
      if (size !== 'smallest') expect(f.rooms).toHaveLength(layout.storeys[i].rooms.length);
      for (const r of f.rooms) materials.add(r.floorMaterialId).add(r.ceilingMaterialId);
      for (const w of f.walls) {
        const l = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
        const own = f.openings.filter((o) => o.hostWallId === w.id).sort((a, b) => a.offset - b.offset);
        own.forEach((o, k) => {
          expect(o.width, `opening in ${l} m wall`).toBeGreaterThan(0.3);
          if (size !== 'smallest') {
            expect(o.offset - o.width / 2).toBeGreaterThanOrEqual(0);
            expect(o.offset + o.width / 2).toBeLessThanOrEqual(l + 0.001);
            expect(o.sillHeight + o.height).toBeLessThanOrEqual(w.height + 0.001);
            if (k) expect(o.offset - o.width / 2, `${t.id} overlapping openings at ${o.offset} of ${l}`).toBeGreaterThanOrEqual(own[k - 1].offset + own[k - 1].width / 2 - 0.001);
          }
        });
        if (w.leftMaterialId) materials.add(w.leftMaterialId);
        if (w.rightMaterialId) materials.add(w.rightMaterialId);
      }
      for (const m of f.structure ?? []) materials.add(m.materialId);
      for (const item of f.items) {
        const def = item.source.kind === 'catalog' ? getCatalogItem(item.source.catalogItemId) : undefined;
        expect(def, JSON.stringify(item.source)).toBeDefined();
        for (const m of Object.values(item.materialOverrides ?? {})) materials.add(m);
      }
    });
    for (const m of materials) expect(findMaterial([], m), m).toBeDefined();
  });
});

describe('templates', () => {
  it('bring parameters into range', () => {
    const t = findTemplate('warehouse')!;
    expect(completeParams(t, { length: 5000, docks: 2.6, frame: 'nonsense', yard: 'yes' })).toMatchObject({ length: 200, docks: 3, frame: 'truss', yard: true, width: 40 });
  });
  it('are added to a project in one step, clear of what is there', () => {
    const store = useProjectStore.getState;
    store().loadProject(createShowHome());
    const before = store().doc;
    const { undo, beginHistoryGroup, endHistoryGroup } = store();
    beginHistoryGroup();
    const { at, group } = addLayout(buildTemplate(findTemplate('basketball')!, { hall: false }), 'Court');
    endHistoryGroup();
    const { site, building } = store().doc;
    expect(group).toBe('Court');
    expect(site.roof).toEqual(before.site.roof);
    expect(at.x).toBeGreaterThan(10);
    expect(site.markings!.every((m) => m.group === 'Court')).toBe(true);
    expect(building.floors[0].items.length).toBeGreaterThan(before.building.floors[0].items.length);
    const zone = site.zones.at(-1)!;
    for (const w of building.floors[0].walls) expect(pointInPolygon(w.start, zone.boundary)).toBe(false);
    undo();
    expect(store().doc).toBe(before);
  });
  it('replace what was there', () => {
    const store = useProjectStore.getState;
    store().loadProject(createShowHome());
    addLayout(buildTemplate(findTemplate('multistorey')!, { storeys: 3 }), 'Car park', { replace: true });
    const { floors } = store().doc.building;
    expect(floors).toHaveLength(3);
    expect(floors.every((f) => Math.abs(f.height - 2.9) < 1e-9 && f.rooms.length === 1 && f.walls.length === 4)).toBe(true);
    expect(floors[2].elevation).toBeCloseTo(6.2);
  });
});
