import { Sparkles } from 'lucide-react';
import { formatArea } from '../../../geometry/units';
import { facesOfRoom, finishOf } from '../../../geometry/wallFinishes';
import { useEditStore } from '../../../render3d/edit/editStore';
import { paintRoomWalls } from '../../../render3d/edit/finishes';
import { useProjectStore } from '../../../state/projectStore';
import type { Floor, Room } from '../../../types/model';
import { MaterialField } from '../../materials/MaterialField';
import { Button, Field, Section, TextField } from '../../ui';
import { usePanelStore } from '../panelStore';

export function RoomProperties({ floor, room }: { floor: Floor; room: Room }) {
  const updateRoom = useProjectStore((s) => s.updateRoom);
  const units = useProjectStore((s) => s.settings.units);
  const setSurface = useEditStore((s) => s.setSurface);

  const wallIds = new Set(facesOfRoom(floor, room).map((f) => finishOf(floor.walls.find((w) => w.id === f.wallId)!, f)));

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
        <MaterialField label="Walls" testid="prop-walls-material" value={wallIds.size === 1 ? [...wallIds][0] : undefined} onChange={(id) => paintRoomWalls(floor, room, id)} />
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
