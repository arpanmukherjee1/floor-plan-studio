// Bottom bar of the 3D view: actions for the selected item, or a hint about what a click will do.
import { Copy, Pencil, Replace, RotateCcw, RotateCw, Trash2, TriangleAlert, X } from 'lucide-react';
import { findMaterial } from '../../catalog/materials';
import { useEditStore } from '../../render3d/edit/editStore';
import { finishTarget, itemName, targetLabel } from '../../render3d/edit/finishes';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { structureLabel } from '../../structures/labels';
import { deleteSelection, duplicateSelection, editCustomObject, rotateSelection, startReplacing } from '../panels/itemActions';
import { usePanelStore } from '../panels/panelStore';
import { Button, IconButton } from '../ui';
import { Hint } from './Walkthrough3DControls';

export function SelectionBar() {
  const doc = useProjectStore((s) => s.doc);
  const floor = getFloor(doc, useViewStore((s) => s.activeFloorId));
  const selection = useSelectionStore((s) => s.selection);
  const tool = useSelectionStore((s) => s.tool);
  const { brushMaterialId, surface, along, blocked } = useEditStore();

  if (tool === 'place') return <Hint>Click to place, R to turn, Esc to cancel</Hint>;
  if (tool === 'door' || tool === 'window') return <Hint>Click a wall to add a {tool}, Esc to cancel</Hint>;
  if (tool === 'note') return <Hint>Click the floor to pin a note</Hint>;
  if (brushMaterialId) return <Hint>Painting with {findMaterial(doc.materials, brushMaterialId)?.name}. Esc to stop</Hint>;
  if (!selection.length) return <Hint>Click furniture, a wall or a floor to edit it</Hint>;

  const ref = selection[0];
  const item = ref.type === 'item' ? floor?.items.find((i) => i.id === ref.id) : undefined;
  const target = finishTarget(ref, surface, along, floor, doc.customObjects);
  const label = item ? itemName(doc, item) : target ? targetLabel(doc, floor, target) : (structureLabel(doc, floor, ref) ?? ref.type);
  const structural = ref.type === 'member' || ref.type === 'marking';

  return (
    <div data-testid="selection-bar" className="pointer-events-auto flex max-w-full items-center gap-0.5 rounded-xl border border-line bg-panel p-1 pl-3 shadow-lg">
      <span className="mr-2 max-w-48 truncate font-medium">{selection.length > 1 ? `${selection.length} selected` : label}</span>
      {blocked && (
        <span className="mr-2 flex items-center gap-1 whitespace-nowrap text-xs text-amber-700 dark:text-amber-400">
          <TriangleAlert size={13} /> Overlaps
        </span>
      )}
      {item ? (
        <>
          <IconButton label="Turn left 15° (Shift+R)" data-testid="sel-rotate-left" onClick={() => rotateSelection(-15)}>
            <RotateCcw size={16} />
          </IconButton>
          <IconButton label="Turn right 15° (R)" data-testid="sel-rotate-right" onClick={() => rotateSelection(15)}>
            <RotateCw size={16} />
          </IconButton>
          <IconButton label="Duplicate (Ctrl+D)" data-testid="sel-duplicate" onClick={duplicateSelection}>
            <Copy size={16} />
          </IconButton>
          {item.source.kind === 'custom' && (
            <IconButton label="Edit in Object Studio" data-testid="sel-edit-custom" onClick={() => editCustomObject(item)}>
              <Pencil size={16} />
            </IconButton>
          )}
          <IconButton label="Replace with another item" data-testid="sel-replace" onClick={() => startReplacing(item.id)}>
            <Replace size={16} />
          </IconButton>
          <IconButton label="Delete (Del)" data-testid="sel-delete" onClick={deleteSelection}>
            <Trash2 size={16} />
          </IconButton>
        </>
      ) : (
        target && (
          <Button variant="primary" className="h-7" data-testid="sel-finish" onClick={() => usePanelStore.getState().openTab('materials')}>
            Change finish
          </Button>
        )
      )}
      {structural && (
        <IconButton label="Delete (Del)" data-testid="sel-delete" onClick={deleteSelection}>
          <Trash2 size={16} />
        </IconButton>
      )}
      <IconButton label="Deselect (Esc)" onClick={() => useSelectionStore.getState().clearSelection()}>
        <X size={16} />
      </IconButton>
    </div>
  );
}
