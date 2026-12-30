import { DEFAULT_WALL_MATERIAL_ID } from '../../../catalog/materials';
import { formatLength } from '../../../geometry/units';
import { finishOf } from '../../../geometry/wallFinishes';
import { wallLength } from '../../../geometry/walls';
import { useEditStore } from '../../../render3d/edit/editStore';
import { activeFace, namedFaces, paintFaces, paintRoomWalls } from '../../../render3d/edit/finishes';
import { useProjectStore } from '../../../state/projectStore';
import type { Floor, Wall } from '../../../types/model';
import { MaterialField } from '../../materials/MaterialField';
import { Button, Field, Section } from '../../ui';
import { LengthField } from './LengthField';

export function WallProperties({ floor, wall }: { floor: Floor; wall: Wall }) {
  const updateWall = useProjectStore((s) => s.updateWall);
  const units = useProjectStore((s) => s.settings.units);
  const { surface, along } = useEditStore();
  const faces = namedFaces(floor, wall);
  const active = activeFace(faces, surface, along);
  const room = active?.room;

  return (
    <>
      <Section title="Finish">
        {faces.map((f) => (
          <div key={f.key} onPointerDown={() => useEditStore.getState().setSurface(f.side, (f.from + f.to) / 2)}>
            <MaterialField label={f.label} testid={`prop-material-${f.key}`} value={finishOf(wall, f)} active={faces.length > 1 && f === active} onChange={(id) => paintFaces(floor.id, [f], id)} />
          </div>
        ))}
        {room && (
          <Button className="mt-1" data-testid="paint-room" onClick={() => paintRoomWalls(floor, room, finishOf(wall, active) ?? DEFAULT_WALL_MATERIAL_ID)}>
            Use on all walls of {room.name}
          </Button>
        )}
      </Section>
      <Section title="Size">
        <Field label="Length">
          <span className="pr-2 tabular-nums">{formatLength(wallLength(wall), units)}</span>
        </Field>
        <LengthField label="Thickness" testid="prop-thickness" value={wall.thickness} min={0.02} max={1} step={0.01} onChange={(thickness) => updateWall(floor.id, wall.id, { thickness })} />
        <LengthField label="Height" testid="prop-height" value={wall.height} min={0.3} max={20} onChange={(height) => updateWall(floor.id, wall.id, { height })} />
      </Section>
    </>
  );
}
