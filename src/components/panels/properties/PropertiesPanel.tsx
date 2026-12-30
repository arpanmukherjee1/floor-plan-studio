// Inspector for the selected entity. Picks the form for its type; each form lives in its own file.
import { Trash2 } from 'lucide-react';
import { getFloor, useProjectStore } from '../../../state/projectStore';
import { useSelectionStore } from '../../../state/selectionStore';
import { useViewStore } from '../../../state/viewStore';
import type { EntityRef, Floor } from '../../../types/model';
import { Button } from '../../ui';
import { deleteSelection } from '../itemActions';
import { ItemProperties } from './ItemProperties';
import { MarkingProperties, MemberProperties } from './StructureProperties';
import { NoteProperties } from './NoteProperties';
import { OpeningProperties } from './OpeningProperties';
import { RoomProperties } from './RoomProperties';
import { WallProperties } from './WallProperties';

function formFor(ref: EntityRef, floor: Floor) {
  const find = <T extends { id: string }>(list: T[]) => list.find((x) => x.id === ref.id);
  switch (ref.type) {
    case 'item': {
      const item = find(floor.items);
      return item && <ItemProperties key={ref.id} floor={floor} item={item} />;
    }
    case 'wall': {
      const wall = find(floor.walls);
      return wall && <WallProperties key={ref.id} floor={floor} wall={wall} />;
    }
    case 'room': {
      const room = find(floor.rooms);
      return room && <RoomProperties key={ref.id} floor={floor} room={room} />;
    }
    case 'opening': {
      const opening = find(floor.openings);
      return opening && <OpeningProperties key={ref.id} floor={floor} opening={opening} />;
    }
    case 'note': {
      const note = find(floor.notes);
      return note && <NoteProperties key={ref.id} floor={floor} note={note} />;
    }
    default:
      return null; // zones and fences are edited in the Site tab
  }
}

/** Members and markings are edited many at a time: all columns of a hall, all lines of a pitch. */
function formForMany(selection: EntityRef[], floor: Floor) {
  const type = selection[0]?.type;
  if ((type !== 'member' && type !== 'marking') || selection.some((r) => r.type !== type)) return null;
  const ids = selection.map((r) => r.id);
  return type === 'member' ? <MemberProperties key={ids[0]} floor={floor} ids={ids} /> : <MarkingProperties key={ids[0]} ids={ids} />;
}

export function PropertiesPanel() {
  const selection = useSelectionStore((s) => s.selection);
  const floor = getFloor(useProjectStore((s) => s.doc), useViewStore((s) => s.activeFloorId));
  const form = floor && (formForMany(selection, floor) ?? (selection.length === 1 ? formFor(selection[0], floor) : null));

  if (!form && selection.length < 2)
    return <p className="p-6 text-center text-muted">Select a wall, room, door, window or item to edit it.</p>;
  return (
    <div data-testid="properties-panel" className="flex min-h-0 flex-1 flex-col">
      <div className="fp-scroll min-h-0 flex-1 overflow-y-auto">
        {form ?? <p className="p-6 text-center text-muted">{selection.length} things selected</p>}
      </div>
      <div className="border-t border-line p-3">
        <Button variant="danger" className="w-full" data-testid="prop-delete" onClick={deleteSelection}>
          <Trash2 size={14} /> Delete
        </Button>
      </div>
    </div>
  );
}
