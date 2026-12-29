import { DEFAULT_WALL_MATERIAL_ID } from '../../../catalog/materials';
import { sideFaces, wallFacesOfRoom } from '../../../geometry/roomFaces';
import { formatLength } from '../../../geometry/units';
import { wallLength } from '../../../geometry/walls';
import { useEditStore } from '../../../render3d/edit/editStore';
import { sideLabel } from '../../../render3d/edit/finishes';
import { useProjectStore } from '../../../state/projectStore';
import type { Floor, Wall } from '../../../types/model';
import { MaterialField } from '../../materials/MaterialField';
import { Button, Field, Section } from '../../ui';
import { LengthField } from './LengthField';

const SIDES = [
  { side: 'left', key: 'leftMaterialId' },
  { side: 'right', key: 'rightMaterialId' },
] as const;

export function WallProperties({ floor, wall }: { floor: Floor; wall: Wall }) {
  const updateWall = useProjectStore((s) => s.updateWall);
  const units = useProjectStore((s) => s.settings.units);
  const surface = useEditStore((s) => s.surface);
  const active = SIDES.find((s) => s.side === surface) ?? SIDES[0];
  const room = floor.rooms.find((r) => sideFaces(wall, active.side, r.boundary));

  const paintRoom = () => {
    const ps = useProjectStore.getState();
    const id = wall[active.key] ?? DEFAULT_WALL_MATERIAL_ID;
    ps.beginHistoryGroup();
    for (const f of wallFacesOfRoom(room!, floor.walls)) ps.updateWall(floor.id, f.wallId, f.side === 'left' ? { leftMaterialId: id } : { rightMaterialId: id });
    ps.endHistoryGroup();
  };

  return (
    <>
      <Section title="Finish">
        {SIDES.map(({ side, key }) => (
          <div key={side} onPointerDown={() => useEditStore.getState().setSurface(side)}>
            <MaterialField
              label={sideLabel(floor, wall, side)}
              testid={`prop-material-${side}`}
              value={wall[key]}
              onChange={(id) => updateWall(floor.id, wall.id, { [key]: id })}
            />
          </div>
        ))}
        {room && (
          <Button className="mt-1" data-testid="paint-room" onClick={paintRoom}>
            Use on all walls of {room.name}
          </Button>
        )}
      </Section>
      <Section title="Size">
        <Field label="Length">
          <span className="pr-2 tabular-nums">{formatLength(wallLength(wall), units)}</span>
        </Field>
        <LengthField label="Thickness" testid="prop-thickness" value={wall.thickness} min={0.02} max={1} step={0.01} onChange={(thickness) => updateWall(floor.id, wall.id, { thickness })} />
        <LengthField label="Height" testid="prop-height" value={wall.height} min={0.3} max={10} onChange={(height) => updateWall(floor.id, wall.id, { height })} />
      </Section>
    </>
  );
}
