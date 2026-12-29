import { Group, Path, Rect } from 'react-konva';
import type Konva from 'konva';
import { findMaterial } from '../../catalog/materials';
import { getCatalogItem } from '../../catalog/registry';
import { itemSlots } from '../../render3d/edit/finishes';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { CustomObject, MaterialDef, PlacedItem } from '../../types/model';
import { mix, useCanvasColors } from '../colors';
import { itemFootprint } from '../itemFootprint';
import { itemSymbol, symbolLayer } from '../symbols/itemSymbol';

/** The colour an item reads as: its main material, quietened so linework stays legible. */
function tintOf(item: PlacedItem, materials: MaterialDef[], customs: CustomObject[]): string {
  const slot = itemSlots(item, customs)[0];
  return findMaterial(materials, slot?.materialId)?.flatColor ?? '#a9adb3';
}

/** Placed furniture as plan symbols; draggable (grid-snapped) and selectable. */
export function ItemsLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const floor = useProjectStore((s) => getFloor(s.doc, activeFloorId));
  const uploadedAssets = useProjectStore((s) => s.doc.uploadedAssets);
  const customObjects = useProjectStore((s) => s.doc.customObjects);
  const materials = useProjectStore((s) => s.doc.materials);
  const selection = useSelectionStore((s) => s.selection);
  const tool = useSelectionStore((s) => s.tool);
  const colors = useCanvasColors();

  if (!floor) return null;
  const selectedIds = new Set(selection.filter((r) => r.type === 'item').map((r) => r.id));

  const onClick = (e: Konva.KonvaEventObject<MouseEvent>, id: string) => {
    if (useSelectionStore.getState().tool !== 'select') return;
    e.cancelBubble = true;
    const ref = { type: 'item' as const, id };
    if (e.evt.shiftKey) useSelectionStore.getState().toggleSelect(ref);
    else useSelectionStore.getState().select([ref]);
  };

  const onDragStart = (id: string) => {
    if (!useSelectionStore.getState().isSelected({ type: 'item', id })) {
      useSelectionStore.getState().select([{ type: 'item', id }]);
    }
  };

  const onDragEnd = (e: Konva.KonvaEventObject<DragEvent>, item: PlacedItem) => {
    const st = useProjectStore.getState();
    const g = st.settings.snap.grid ? st.settings.gridSize : 0;
    const snap = (v: number) => (g ? Math.round(v / g) * g : v);
    st.updateItem(floor.id, item.id, {
      transform: {
        ...item.transform,
        position: { ...item.transform.position, x: snap(e.target.x()), z: snap(e.target.y()) },
      },
    });
  };

  const defOf = (it: PlacedItem) => (it.source.kind === 'catalog' ? getCatalogItem(it.source.catalogItemId) : undefined);
  const ordered = [...floor.items].sort((a, b) => symbolLayer(defOf(a)) - symbolLayer(defOf(b)));

  return (
    <>
      {ordered.map((it) => {
        const { w, d } = itemFootprint(it, { uploadedAssets, customObjects });
        const sel = selectedIds.has(it.id);
        const tint = tintOf(it, materials, customObjects);
        const fills = { body: mix(tint, colors.bg, 0.5), light: mix(tint, colors.bg, 0.72) };
        return (
          <Group
            key={it.id}
            x={it.transform.position.x}
            y={it.transform.position.z}
            rotation={(it.transform.rotationY * 180) / Math.PI}
            draggable={tool === 'select' && !it.locked}
            onClick={(e) => onClick(e, it.id)}
            onTap={(e) => onClick(e as unknown as Konva.KonvaEventObject<MouseEvent>, it.id)}
            onDragStart={() => onDragStart(it.id)}
            onDragEnd={(e) => onDragEnd(e, it)}
          >
            {/* grab area: some symbols are mostly gaps */}
            <Rect x={-w / 2} y={-d / 2} width={w} height={d} fill="transparent" />
            {itemSymbol(defOf(it), w, d).map((m, i) => (
              <Path
                key={i}
                data={m.d}
                fill={m.fill && fills[m.fill]}
                stroke={sel ? colors.wallSelected : colors.symbol}
                strokeWidth={(sel ? 1.6 : 1) / zoom}
                dash={m.dash ? [5 / zoom, 4 / zoom] : undefined}
                perfectDrawEnabled={false}
                listening={false}
              />
            ))}
            {sel && (
              <Rect
                x={-w / 2 - 4 / zoom}
                y={-d / 2 - 4 / zoom}
                width={w + 8 / zoom}
                height={d + 8 / zoom}
                cornerRadius={3 / zoom}
                stroke={colors.wallSelected}
                strokeWidth={1.25 / zoom}
                listening={false}
              />
            )}
          </Group>
        );
      })}
    </>
  );
}
