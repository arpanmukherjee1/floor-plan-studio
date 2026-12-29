import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '../lib/factory';
import { useProjectStore } from './projectStore';

function reset() {
  const p = createEmptyProject('Test');
  useProjectStore.getState().loadProject(p);
  return useProjectStore.getState().doc.building.floors[0].id;
}

describe('projectStore: walls + history', () => {
  let floorId: string;
  beforeEach(() => {
    floorId = reset();
  });

  it('adds a wall and tracks history', () => {
    const s = useProjectStore.getState();
    expect(s.doc.building.floors[0].walls).toHaveLength(0);
    s.addWall(floorId, { start: { x: 0, y: 0 }, end: { x: 4, y: 0 } });
    expect(useProjectStore.getState().doc.building.floors[0].walls).toHaveLength(1);
    expect(useProjectStore.getState().past).toHaveLength(1);
  });

  it('undo and redo restore wall state', () => {
    const s = useProjectStore.getState();
    s.addWall(floorId, { start: { x: 0, y: 0 }, end: { x: 4, y: 0 } });
    s.undo();
    expect(useProjectStore.getState().doc.building.floors[0].walls).toHaveLength(0);
    expect(useProjectStore.getState().future).toHaveLength(1);
    s.redo();
    expect(useProjectStore.getState().doc.building.floors[0].walls).toHaveLength(1);
  });

  it('uses default wall thickness and floor height', () => {
    const id = useProjectStore.getState().addWall(floorId, { start: { x: 0, y: 0 }, end: { x: 2, y: 0 } });
    const wall = useProjectStore.getState().doc.building.floors[0].walls.find((w) => w.id === id)!;
    expect(wall.thickness).toBeCloseTo(0.1, 6);
    expect(wall.height).toBeCloseTo(2.7, 6);
  });
});

describe('projectStore: settings are not in history', () => {
  beforeEach(() => reset());

  it('changing units does not create an undo entry', () => {
    expect(useProjectStore.getState().past).toHaveLength(0);
    useProjectStore.getState().setUnits('imperial');
    expect(useProjectStore.getState().settings.units).toBe('imperial');
    expect(useProjectStore.getState().past).toHaveLength(0);
  });
});

describe('projectStore: floors', () => {
  beforeEach(() => reset());

  it('adds floors with increasing elevation', () => {
    const before = useProjectStore.getState().doc.building.floors.length;
    useProjectStore.getState().addFloor();
    const floors = useProjectStore.getState().doc.building.floors;
    expect(floors).toHaveLength(before + 1);
    expect(floors[1].elevation).toBeGreaterThan(floors[0].elevation);
  });
});

describe('projectStore: deleteEntities cascades openings on wall delete', () => {
  beforeEach(() => reset());

  it('removes openings hosted by deleted walls', () => {
    const fid = useProjectStore.getState().doc.building.floors[0].id;
    const wallId = useProjectStore.getState().addWall(fid, { start: { x: 0, y: 0 }, end: { x: 4, y: 0 } });
    useProjectStore.getState().addOpening(fid, {
      kind: 'door',
      hostWallId: wallId,
      offset: 2,
      width: 0.9,
      height: 2.1,
      sillHeight: 0,
    });
    expect(useProjectStore.getState().doc.building.floors[0].openings).toHaveLength(1);
    useProjectStore.getState().deleteEntities(fid, [{ type: 'wall', id: wallId }]);
    expect(useProjectStore.getState().doc.building.floors[0].walls).toHaveLength(0);
    expect(useProjectStore.getState().doc.building.floors[0].openings).toHaveLength(0);
  });
});

describe('projectStore: duplicateItems', () => {
  beforeEach(() => reset());

  it('clones items with new ids and an offset', () => {
    const fid = useProjectStore.getState().doc.building.floors[0].id;
    const id = useProjectStore.getState().addItem(fid, {
      source: { kind: 'catalog', catalogItemId: 'sofa.3seat' },
      transform: { position: { x: 1, y: 0, z: 1 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } },
      params: { width: 2.3 },
    });
    const newIds = useProjectStore.getState().duplicateItems(fid, [id]);
    expect(newIds).toHaveLength(1);
    expect(newIds[0]).not.toBe(id);
    const items = useProjectStore.getState().doc.building.floors[0].items;
    expect(items).toHaveLength(2);
    const clone = items.find((i) => i.id === newIds[0])!;
    expect(clone.params).toEqual({ width: 2.3 });
    expect(clone.transform.position.x).toBeCloseTo(1.4, 6);
  });
});
