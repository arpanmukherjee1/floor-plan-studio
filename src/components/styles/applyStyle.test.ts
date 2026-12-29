import { beforeEach, describe, expect, it } from 'vitest';
import { BUILTIN_MATERIALS } from '../../catalog/materials';
import { detectRooms } from '../../geometry/rooms';
import { facesOfRoom, finishOf } from '../../geometry/wallFinishes';
import { createSampleProject } from '../../sample/sampleProject';
import { useProjectStore } from '../../state/projectStore';
import { applyStyle } from './applyStyle';
import { DESIGN_STYLES } from './designStyles';

const floor = () => useProjectStore.getState().doc.building.floors[0];

describe('design styles', () => {
  beforeEach(() => {
    const st = useProjectStore.getState();
    st.loadProject(createSampleProject());
    st.setAutoRooms(
      floor().id,
      detectRooms(floor().walls).map((d, i) => ({
        id: `r${i}`, name: `Room ${i}`, boundary: d.boundary, areaSqm: d.areaSqm, floorMaterialId: 'x', ceilingMaterialId: 'x', auto: true,
      })),
    );
  });

  it('only names materials that exist', () => {
    const known = new Set(BUILTIN_MATERIALS.map((m) => m.id));
    for (const s of DESIGN_STYLES)
      for (const id of [s.wall, s.floor, s.wetFloor, s.ceiling, s.joinery, ...Object.values(s.furniture).flat()]) expect(known, `${s.id}: ${id}`).toContain(id);
  });

  it('finds the inside faces of a room', () => {
    // every wall of the sample touches a room; the four outer ones only from inside
    const faces = floor().rooms.flatMap((r) => facesOfRoom(floor(), r));
    const outer = floor().walls[1]; // right wall borders one room
    expect(faces.filter((f) => f.wallId === outer.id)).toHaveLength(1);
    expect(new Set(faces.filter((f) => f.wallId === floor().walls[4].id).map((f) => f.side)).size).toBe(2); // divider
  });

  it('restyles the whole floor in one undo step', () => {
    const style = DESIGN_STYLES.find((s) => s.id === 'industrial')!;
    applyStyle(style, floor());
    expect(floor().rooms.every((r) => r.floorMaterialId === style.floor)).toBe(true);
    const sofa = floor().items.find((i) => i.source.kind === 'catalog' && i.source.catalogItemId.startsWith('sofa'))!;
    expect(Object.values(sofa.materialOverrides ?? {})).toContain('mat.leather.brown');
    const bed = floor().items.find((i) => i.source.kind === 'catalog' && i.source.catalogItemId.startsWith('bed.'))!;
    expect(bed.materialOverrides).not.toHaveProperty('sheets'); // linen stays linen
    useProjectStore.getState().undo();
    expect(floor().rooms[0].floorMaterialId).toBe('x');
    expect(floor().walls.every((w) => !w.leftMaterialId && !w.rightMaterialId)).toBe(true);
  });

  it('leaves other rooms alone when one room is styled', () => {
    applyStyle(DESIGN_STYLES[3], floor(), floor().rooms[0]);
    expect(floor().rooms[1].floorMaterialId).toBe('x');
    const finishes = (i: number) => facesOfRoom(floor(), floor().rooms[i]).map((f) => finishOf(floor().walls.find((w) => w.id === f.wallId)!, f));
    expect(new Set(finishes(0))).toEqual(new Set([DESIGN_STYLES[3].wall]));
    expect(finishes(1).every((id) => id !== DESIGN_STYLES[3].wall)).toBe(true);
  });
});
