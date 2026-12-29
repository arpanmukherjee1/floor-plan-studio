import { Circle } from 'react-konva';
import type Konva from 'konva';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { PinnedNote } from '../../types/model';
import { useCanvasColors } from '../colors';
import { canDrag } from '../dragging';

const EMPTY: PinnedNote[] = [];

/** Pinned note markers on the plan. Clickable (select tool) to edit in the properties panel. */
export function NotesLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const notes = useProjectStore((s) => getFloor(s.doc, activeFloorId)?.notes ?? EMPTY);
  const selection = useSelectionStore((s) => s.selection);
  const tool = useSelectionStore((s) => s.tool);
  const colors = useCanvasColors();

  const selIds = new Set(selection.filter((r) => r.type === 'note').map((r) => r.id));
  const r = 7 / zoom;

  const onClick = (e: Konva.KonvaEventObject<MouseEvent>, id: string) => {
    if (useSelectionStore.getState().tool !== 'select') return;
    e.cancelBubble = true;
    useSelectionStore.getState().select([{ type: 'note', id }]);
  };

  return (
    <>
      {notes.map((n) => (
        <Circle
          key={n.id}
          x={n.position.x}
          y={n.position.y}
          radius={r}
          fill={n.resolved ? colors.noteDone : colors.noteFill}
          stroke={selIds.has(n.id) ? colors.wallSelected : colors.noteStroke}
          strokeWidth={2 / zoom}
          shadowColor="black"
          shadowBlur={4 / zoom}
          shadowOpacity={0.25}
          perfectDrawEnabled={false}
          onMouseEnter={() => useSelectionStore.getState().setHovered({ type: 'note', id: n.id })}
          onMouseLeave={() => useSelectionStore.getState().setHovered(null)}
          onClick={(e) => onClick(e, n.id)}
          onTap={(e) => onClick(e as unknown as Konva.KonvaEventObject<MouseEvent>, n.id)}
          draggable={canDrag(tool, selIds.has(n.id))}
          onDragEnd={(e) => {
            e.cancelBubble = true;
            if (activeFloorId) useProjectStore.getState().updateNote(activeFloorId, n.id, { position: e.target.position() });
          }}
        />
      ))}
    </>
  );
}
