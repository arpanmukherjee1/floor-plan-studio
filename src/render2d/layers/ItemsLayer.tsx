import { useRef } from 'react';
import { Circle, Group, Path, Rect } from 'react-konva';
import type Konva from 'konva';
import { findMaterial } from '../../catalog/materials';
import { ridersOf } from '../../catalog/placement';
import { getCatalogItem } from '../../catalog/registry';
import { moveItems, selectedItems } from '../../components/panels/itemActions';
import { itemSlots } from '../../render3d/edit/finishes';
import { snapAngle } from '../../render3d/edit/placement';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { CustomObject, Floor, MaterialDef, PlacedItem, Transform } from '../../types/model';
import { mix, useCanvasColors } from '../colors';
import { canDrag } from '../dragging';
import { itemFootprint } from '../itemFootprint';
import { facingPoint, movedTo } from '../planPlacement';
import { itemSymbol, symbolLayer } from '../symbols/itemSymbol';

/** The colour an item reads as: its main material, quietened so linework stays legible. */
function tintOf(item: PlacedItem, materials: MaterialDef[], customs: CustomObject[]): string {
  const slot = itemSlots(item, customs)[0];
  return findMaterial(materials, slot?.materialId)?.flatColor ?? '#a9adb3';
}

interface Drag {
  chosen: PlacedItem[];
  followers: { node: Konva.Node; x: number; y: number }[];
  to: Transform;
}

/** Placed furniture as plan symbols: click to select, drag to move (snaps to walls; Alt: freely). */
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
  const drag = useRef<Drag | null>(null);

  if (!floor) return null;
  const selectedIds = new Set(selection.filter((r) => r.type === 'item').map((r) => r.id));

  const onClick = (e: Konva.KonvaEventObject<MouseEvent>, id: string) => {
    if (useSelectionStore.getState().tool !== 'select') return;
    e.cancelBubble = true;
    const ref = { type: 'item' as const, id };
    if (e.evt.shiftKey) useSelectionStore.getState().toggleSelect(ref);
    else useSelectionStore.getState().select([ref]);
  };

  /** Dragging one of several selected items moves them all; things standing on them come along. */
  const onDragStart = (e: Konva.KonvaEventObject<DragEvent>, item: PlacedItem) => {
    const sel = useSelectionStore.getState();
    if (!sel.isSelected({ type: 'item', id: item.id })) sel.select([{ type: 'item', id: item.id }]);
    const chosen = selectedItems().filter((i) => !i.locked);
    const followers = new Set([...chosen, ...chosen.flatMap((i) => ridersOf(i, floor.items, customObjects))]);
    followers.delete(item);
    const layer = e.target.getLayer()!;
    drag.current = { chosen, followers: [...followers].flatMap((it) => layer.findOne(`#${it.id}`) ?? []).map((node) => ({ node, x: node.x(), y: node.y() })), to: item.transform };
  };

  const onDragMove = (e: Konva.KonvaEventObject<DragEvent>, item: PlacedItem) => {
    if (!drag.current) return;
    const to = movedTo(item, { x: e.target.x(), y: e.target.y() }, floor, { uploadedAssets, customObjects }, e.evt.altKey || drag.current.chosen.length > 1);
    drag.current.to = to;
    const { x, z } = to.position;
    e.target.position({ x, y: z });
    e.target.rotation((to.rotationY * 180) / Math.PI);
    for (const f of drag.current.followers) f.node.position({ x: f.x + x - item.transform.position.x, y: f.y + z - item.transform.position.z });
  };

  const onDragEnd = (e: Konva.KonvaEventObject<DragEvent>, item: PlacedItem) => {
    e.cancelBubble = true; // the stage pans on drag end
    if (!drag.current) return;
    const { chosen, to } = drag.current;
    drag.current = null;
    const by = { x: to.position.x - item.transform.position.x, z: to.position.z - item.transform.position.z };
    moveItems(
      floor,
      chosen.map((it) => {
        const p = it.transform.position;
        return { item: it, to: it.id === item.id ? to : { ...it.transform, position: { ...p, x: p.x + by.x, z: p.z + by.z } } };
      }),
    );
  };

  const only = selection.length === 1 ? floor.items.find((i) => i.id === selection[0].id) : undefined;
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
            id={it.id}
            x={it.transform.position.x}
            y={it.transform.position.z}
            rotation={(it.transform.rotationY * 180) / Math.PI}
            draggable={canDrag(tool, sel) && !it.locked}
            onClick={(e) => onClick(e, it.id)}
            onTap={(e) => onClick(e as unknown as Konva.KonvaEventObject<MouseEvent>, it.id)}
            onDragStart={(e) => onDragStart(e, it)}
            onDragMove={(e) => onDragMove(e, it)}
            onDragEnd={(e) => onDragEnd(e, it)}
          >
            {/* grab area: some symbols are mostly gaps; lamps are held by the rim so the table under them stays in reach */}
            {!sel && defOf(it)?.mount === 'ceiling' ? (
              <Rect x={-w / 2} y={-d / 2} width={w} height={d} stroke="transparent" hitStrokeWidth={8 / zoom} />
            ) : (
              <Rect x={-w / 2} y={-d / 2} width={w} height={d} fill="transparent" />
            )}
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
      {only && !only.locked && <TurnHandle key={only.id} floor={floor} item={only} depth={itemFootprint(only, { uploadedAssets, customObjects }).d} zoom={zoom} />}
    </>
  );
}

/** Knob in front of the selected item; drag it round to turn the item (Shift: 1° steps). */
function TurnHandle({ floor, item, depth, zoom }: { floor: Floor; item: PlacedItem; depth: number; zoom: number }) {
  const colors = useCanvasColors();
  const angle = useRef<number | null>(null);
  const { position: p, rotationY } = item.transform;
  const reach = depth / 2 + 22 / zoom;
  const knob = (r: number) => ({ x: p.x - Math.sin(r) * reach, y: p.z + Math.cos(r) * reach });

  const onDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
    const r = snapAngle(facingPoint({ x: p.x, y: p.z }, e.target.position()), e.evt.shiftKey);
    angle.current = r;
    e.target.position(knob(r));
    e.target.getLayer()?.findOne(`#${item.id}`)?.rotation((r * 180) / Math.PI);
  };
  const onDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    e.cancelBubble = true;
    if (angle.current !== null) moveItems(floor, [{ item, to: { ...item.transform, rotationY: angle.current } }]);
  };
  return (
    <Circle
      {...knob(rotationY)}
      radius={6 / zoom}
      hitStrokeWidth={16 / zoom}
      fill={colors.handle}
      stroke={colors.handleStroke}
      strokeWidth={2 / zoom}
      draggable
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onMouseEnter={(e) => (e.target.getStage()!.container().style.cursor = 'grab')}
      onMouseLeave={(e) => (e.target.getStage()!.container().style.cursor = '')}
    />
  );
}
