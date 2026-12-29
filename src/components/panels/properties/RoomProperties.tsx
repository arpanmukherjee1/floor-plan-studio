import { Sparkles } from 'lucide-react';
import { wallFacesOfRoom } from '../../../geometry/roomFaces';
import { formatArea } from '../../../geometry/units';
import { useEditStore } from '../../../render3d/edit/editStore';
import { useProjectStore } from '../../../state/projectStore';
import type { Floor, Id, Room } from '../../../types/model';
import { MaterialField } from '../../materials/MaterialField';
import { Button, Field, Section, TextField } from '../../ui';
import { usePanelStore } from '../panelStore';

export function RoomProperties({ floor, room }: { floor: Floor; room: Room }) {
  const updateRoom = useProjectStore((s) => s.updateRoom);
  const units = useProjectStore((s) => s.settings.units);
  const setSurface = useEditStore((s) => s.setSurface);

  const faces = wallFacesOfRoom(room, floor.walls);
  const wallIds = new Set(
    faces.map((f) => {
      const w = floor.walls.find((x) => x.id === f.wallId);
      return f.side === 'left' ? w?.leftMaterialId : w?.rightMaterialId;
    }),
  );
  const paintWalls = (id: Id) => {
    const ps = useProjectStore.getState();
    ps.beginHistoryGroup();
    for (const f of faces) ps.updateWall(floor.id, f.wallId, f.side === 'left' ? { leftMaterialId: id } : { rightMaterialId: id });
    ps.endHistoryGroup();
  };

  return (
    <>
      <Section title="Room">
        <TextField label="Name" testid="prop-name" value={room.name} onChange={(name) => updateRoom(floor.id, room.id, { name })} />
        <Field label="Area">
          <span className="pr-2 tabular-nums">{formatArea(room.areaSqm, units)}</span>
        </Field>
      </Section>
      <Section title="Finishes">
        <div onPointerDown={() => setSurface('floor')}>
          <MaterialField label="Floor" testid="prop-floor-material" value={room.floorMaterialId} onChange={(id) => updateRoom(floor.id, room.id, { floorMaterialId: id })} />
        </div>
        <MaterialField label="Walls" testid="prop-walls-material" value={wallIds.size === 1 ? [...wallIds][0] : undefined} onChange={paintWalls} />
        <div onPointerDown={() => setSurface('ceiling')}>
          <MaterialField label="Ceiling" testid="prop-ceiling-material" value={room.ceilingMaterialId} onChange={(id) => updateRoom(floor.id, room.id, { ceilingMaterialId: id })} />
        </div>
        <Button className="mt-1" onClick={() => usePanelStore.getState().openTab('styles')}>
          <Sparkles size={14} /> Apply a design style
        </Button>
      </Section>
    </>
  );
}
