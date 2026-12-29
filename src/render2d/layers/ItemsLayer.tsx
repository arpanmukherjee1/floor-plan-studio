import { Group, Line, Rect } from 'react-konva';
import type Konva from 'konva';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { getCatalogItem } from '../../catalog/registry';
import { itemDims } from '../../catalog/builders';
import { findMaterial } from '../../catalog/materials';
import { customObjectSize } from '../../objects/bounds';
import type { CatalogCategory, CustomObject, MaterialDef, PlacedItem } from '../../types/model';
import { useCanvasColors } from '../colors';

const CAT_COLOR: Record<CatalogCategory, string> = {
  seating: '#7c9cbf',
  tables: '#b08968',
  beds: '#9b8bbf',
  storage: '#8a8f98',
  kitchen: '#7fa99b',
  appliances: '#9aa0a6',
  bathroom: '#86c5da',
  dining: '#c0966b',
  office: '#8aa1b1',
  lighting: '#d9b46a',
  outdoor: '#7faE7f',
  decor: '#9ec4a0',
  structural: '#888888',
  electronics: '#3f4650',
  garden: '#6f9a5b',
};

function footprintOf(
  item: PlacedItem,
  uploaded: { id: string; footprint?: { w: number; d: number } }[],
  customs: CustomObject[],
) {
  const src = item.source;
  if (src.kind === 'catalog') {
    const def = getCatalogItem(src.catalogItemId);
    if (def) return itemDims(def, item);
    return { w: 0.6, d: 0.6 };
  }
  if (src.kind === 'custom') return customObjectSize(customs.find((c) => c.id === src.customObjectId));
  const a = uploaded.find((u) => u.id === src.assetId);
  return a?.footprint ?? { w: 0.6, d: 0.6 };
}

function colorOf(item: PlacedItem, materials: MaterialDef[]): string {
  if (item.source.kind === 'catalog') {
    const def = getCatalogItem(item.source.catalogItemId);
    if (def) {
      const matId = item.materialOverrides?.body ?? def.defaultMaterials?.body;
      const mat = findMaterial(materials, matId);
      if (mat) return mat.flatColor;
      return CAT_COLOR[def.category];
    }
  }
  return '#8aa1b1';
}

/** Placed furniture as footprint rectangles; draggable (move, grid-snapped) and selectable. */
export function ItemsLayer() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const zoom = useViewStore((s) => s.twoD.zoom);
  const floor = useProjectStore((s) => getFloor(s.doc, activeFloorId));
  const uploaded = useProjectStore((s) => s.doc.uploadedAssets);
  const customs = useProjectStore((s) => s.doc.customObjects);
  const materials = useProjectStore((s) => s.doc.materials);
  const selection = useSelectionStore((s) => s.selection);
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

  const tool = useSelectionStore.getState().tool;

  return (
    <>
      {floor.items.map((it) => {
        const fp = footprintOf(it, uploaded, customs);
        const w = fp.w * it.transform.scale.x;
        const d = fp.d * it.transform.scale.z;
        const sel = selectedIds.has(it.id);
        return (
          <Group
            key={it.id}
            x={it.transform.position.x}
            y={it.transform.position.z}
            rotation={(it.transform.rotationY * 180) / Math.PI}
            draggable={tool === 'select' && !it.locked}
            onClick={(e) => onClick(e, it.id)}
            onDragStart={() => onDragStart(it.id)}
            onDragEnd={(e) => onDragEnd(e, it)}
          >
            <Rect
              x={-w / 2}
              y={-d / 2}
              width={w}
              height={d}
              cornerRadius={Math.min(w, d) * 0.08}
              fill={colorOf(it, materials)}
              opacity={0.92}
              stroke={sel ? colors.wallSelected : colors.wallStroke}
              strokeWidth={(sel ? 2 : 1) / zoom}
              perfectDrawEnabled={false}
            />
            {/* back edge: furniture faces local +Z (plan +y) */}
            <Line
              points={[-w / 2, -d / 2, w / 2, -d / 2]}
              stroke={sel ? colors.wallSelected : '#ffffff'}
              strokeWidth={2 / zoom}
              opacity={0.7}
              listening={false}
            />
          </Group>
        );
      })}
    </>
  );
}
